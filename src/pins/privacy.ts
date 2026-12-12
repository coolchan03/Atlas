import { logIgnored } from '../utils/logIgnored';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Conversation, Project } from '../types';
import { chatStoreRef, projectStoreRef } from '../stores/storeRefs';
import { parseRecord } from '../utils/parseRecord';

export interface PinSource { id: string; conversationId: string | null }
export interface PinScope { conversations: readonly Conversation[]; projects: readonly Project[] }
let readPins: () => readonly PinSource[] = () => [];
type ArtifactCopy = { conversationId: string; projectId?: string };
let readArtifacts: () => readonly ArtifactCopy[] = () => [];
let artifactReaderReady = () => true;
export function registerArtifactReader(reader: () => readonly ArtifactCopy[], ready = () => true): void { readArtifacts = reader; artifactReaderReady = ready; }
export type RecoveryCopy = {kind:'chat'|'course'|'project'|'agent';originalId:string;projectId?:string};
let readRecovery:()=>readonly RecoveryCopy[]=()=>[];
let recoveryReady=()=>true;
export function registerRecoveryReader(reader:()=>readonly RecoveryCopy[],ready=()=>true){readRecovery=reader;recoveryReady=ready;}
const pending = new Set<string>();
export function registerPinReader(reader: () => readonly PinSource[]): void { readPins = reader; }
export function livePinScope(): PinScope {
  let conversations: Conversation[] = [], projects: Project[] = [];
  try { conversations = chatStoreRef().getState().conversations ?? []; } catch (skippedError) { /* not initialized */ logIgnored('privacy.ts line 20')(skippedError); }
  try { projects = projectStoreRef().getState().projects ?? []; } catch (skippedError) { /* not initialized */ logIgnored('privacy.ts line 21')(skippedError); }
  return { conversations, projects };
}
/** Deleted records cannot use the live chat lookup; verify their saved project and any in-progress PIN operation instead. */
export function recoveryScopeAllowed(source:{kind:'chat'|'course';id?:string;projectId?:string},scope:PinScope):boolean {
  const {kind,id,projectId}=source;
  if(kind==='chat'&&id&&pending.has(`chat:${id}`))return false;
  if(!projectId)return true;
  const project=scope.projects.find(p=>p.id===projectId);
  return !!project&&!project.pinVerifier&&!project.protectedBlob&&!pending.has(`project:${projectId}`);
}
export function isPublicPinSource(id: string | null, scope: PinScope): boolean {
  const source = scope.conversations.find(c => c.id === id);
  if (!source || source.isPrivate || source.pinVerifier || source.protectedBlob || pending.has(`chat:${source.id}`)) return false;
  return recoveryScopeAllowed({kind:'chat',id:source.id,projectId:source.projectId},scope);
}
export function assertPublicPin(pin: PinSource): void {
  const scope = livePinScope();
  const source = scope.conversations.find(c => c.id === pin.conversationId);
  if (!isPublicPinSource(pin.conversationId, scope) || !source?.messages.some(m => m.id === pin.id && !m.isStreaming && !m.isThinking)) {
    throw new Error('Global pins are available only for completed messages in ordinary, saved chats.');
  }
}
/** Keep existing data intact, but exclude unverified or restricted copies from outgoing transfers. */
export function publicPinStorage(raw: string, scope: PinScope): string | null {
  try {
    const root = JSON.parse(raw);
    if (!Array.isArray(root?.state?.pins)) return null;
    root.state.pins = root.state.pins.filter((p: PinSource) => p && isPublicPinSource(p.conversationId, scope));
    return JSON.stringify(root);
  } catch { return null; }
}
type ProtectedKind = 'chat' | 'project';
function sourceIds(id: string, kind: ProtectedKind, scope: PinScope): Set<string> {
  return new Set(kind === 'chat' ? [id] : scope.conversations.filter(c => c.projectId === id).map(c => c.id));
}
const PIN_COPY_ERROR = 'Pinned replies are separate saved copies. Unpin replies from this chat or project before applying PIN protection.';
const ARTIFACT_COPY_ERROR = 'Artifacts are separate saved copies. Remove artifacts from this chat or project and any exported copies before applying PIN protection.';
function artifactCopiesMatch(copies: readonly ArtifactCopy[], target: { id: string; kind: ProtectedKind; ids: Set<string> }): boolean {
  return copies.some(c => target.ids.has(c.conversationId) || (target.kind === 'project' && c.projectId === target.id));
}
const RECOVERY_COPY_ERROR='Recently deleted contains a separate copy from this chat or project. Restore it or remove it permanently in Storage before applying PIN protection.';
function recoveryCopiesMatch(copies:readonly RecoveryCopy[],id:string,kind:ProtectedKind):boolean {
  return copies.some(c=>kind==='chat'?c.kind==='chat'&&c.originalId===id:c.projectId===id||c.kind==='project'&&c.originalId===id);
}
export function recoveryCopies(items:unknown):RecoveryCopy[] {
  if(!Array.isArray(items))throw new Error('Recently deleted could not be verified.');
  return items.map(item=>{
    if(!item||!['chat','course','project','agent'].includes(item.kind)||typeof item.originalId!=='string'||!item.payload||typeof item.payload!=='object'||item.payload.id!==item.originalId)throw new Error('Recently deleted could not be verified. Open Storage to review the records.');
    const projectId=item.payload.projectId;
    if(projectId!=null&&typeof projectId!=='string')throw new Error('Recently deleted contains an invalid project reference.');
    return {kind:item.kind,originalId:item.originalId,projectId:projectId??undefined};
  });
}
export function assertNoLivePinCopies(id: string, kind: ProtectedKind): void {
  const ids = sourceIds(id, kind, livePinScope());
  if (readPins().some(p => p.conversationId !== null && ids.has(p.conversationId))) throw new Error(PIN_COPY_ERROR);
  if (!artifactReaderReady()) throw new Error('Wait for saved artifacts to finish opening before applying protection.');
  if (artifactCopiesMatch(readArtifacts(), { id, kind, ids })) throw new Error(ARTIFACT_COPY_ERROR);
  if(!recoveryReady())throw new Error('Wait for Recently deleted to finish opening before applying protection.');
  if(recoveryCopiesMatch(readRecovery(),id,kind))throw new Error(RECOVERY_COPY_ERROR);
}
export async function assertNoPinCopies(id: string, kind: ProtectedKind): Promise<void> {
  assertNoLivePinCopies(id, kind);
  const artifactRaw = await AsyncStorage.getItem('atlas-artifacts');
  if (artifactRaw != null) {
    const artifacts = parseRecord(artifactRaw, 'Saved artifacts')?.state?.artifacts;
    if (!Array.isArray(artifacts)) throw new Error('Saved artifacts could not be verified. Open the Artifacts page before applying protection.');
    const copies = artifacts.flatMap((a: {source?:ArtifactCopy}) => a?.source ? [a.source] : []);
    if (artifactCopiesMatch(copies, { id, kind, ids: sourceIds(id,kind,livePinScope()) })) throw new Error(ARTIFACT_COPY_ERROR);
  }
  const recoveryRaw=await AsyncStorage.getItem('atlas-trash');
  if(recoveryRaw!=null&&recoveryCopiesMatch(recoveryCopies(parseRecord(recoveryRaw, 'Recovery list')?.state?.items),id,kind))throw new Error(RECOVERY_COPY_ERROR);
  const raw = await AsyncStorage.getItem('atlas-pins');
  if (raw == null) return;
  const pins = parseRecord(raw, 'Saved pins')?.state?.pins;
  if (!Array.isArray(pins)) throw new Error('Saved pins could not be verified. Open the Pinned page before applying protection.');
  const ids = sourceIds(id, kind, livePinScope());
  if (pins.some((p: PinSource) => p && p.conversationId !== null && ids.has(p.conversationId))) throw new Error(PIN_COPY_ERROR);
}
/** Prevent new copies while asynchronous PIN encryption is in progress. */
export function beginPinProtection(id: string, kind: ProtectedKind): () => void {
  const key = `${kind}:${id}`;
  if (pending.has(key)) throw new Error('PIN protection is already in progress.');
  pending.add(key);
  return () => { pending.delete(key); };
}

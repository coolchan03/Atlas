import RNFS from 'react-native-fs';
import { NativeModules, Platform } from 'react-native';
import logger from '../utils/logger';
import type { RagDocument } from '../services/rag/database';
import { parseRecord } from '../utils/parseRecord';

/**
 * Encrypted document vault for a PIN-protected project.
 *
 * A normal project keeps its knowledge base (document names, text chunks, embeddings) in the
 * plain rag.db. A protected project keeps all of it here instead: one JSON file per project,
 * encrypted as a whole with the project's PIN-bound key (kind "project", id "<projectId>-docs").
 * Nothing about its documents is written to rag.db or AsyncStorage. The decrypted copy lives in
 * memory only while the project is unlocked and is dropped when it re-locks.
 */
interface VaultChunk { content: string; position: number; embedding: number[] }
export interface VaultDoc {
  id: number; name: string; path: string; size: number; createdAt: string; enabled: number; chunks: VaultChunk[];
  /** Exact text of a note written in Atlas (chunks alone drop spacing and overlap long paragraphs). */
  text?: string;
}
export interface VaultEmbeddingRow {
  chunk_rowid: number; doc_id: number; name: string; content: string; position: number; embedding: number[];
}
export type NewVaultDoc = Pick<VaultDoc, 'name' | 'path' | 'size' | 'chunks' | 'text'>;

const open = new Map<string, VaultDoc[]>();
let lockEpoch=0;
let seq = 0;
/** Vault documents get negative ids so they can never collide with rag.db row ids. */
export const newVaultDocId = (): number => -(Date.now() * 1000 + (seq++ % 1000));
export const isVaultDocId = (id: number): boolean => id < 0;

const dir = () => `${RNFS.DocumentDirectoryPath}/atlas-protected-docs`;
const fileKey=(projectId:string)=>projectId.replace(/[^A-Za-z0-9_-]/g,'_');
const filePath = (projectId: string) => `${dir()}/${fileKey(projectId)}.vault`;
const itemId = (projectId: string) => `${projectId.replace(/[^A-Za-z0-9_-]/g, '_')}-docs`;

const native = () => {
  const mod = NativeModules.AtlasDevice;
  if (Platform.OS !== 'android' || !mod?.encryptProtectedItem || !mod?.decryptProtectedItem)
    throw new Error('Updated Android Atlantis encryption is required.');
  return mod as {
    encryptProtectedItem(kind: string, id: string, plain: string, pin: string, verifier: string): Promise<string>;
    decryptProtectedItem(kind: string, id: string, blob: string, pin: string, verifier: string): Promise<string>;
    removeProtectedItemKey(kind: string, id: string, pin: string, verifier: string): Promise<boolean>;
    commitProtectedVaultFile?(key:string,blob:string):Promise<boolean>;
  };
};

let chain: Promise<unknown> = Promise.resolve();
const serial = <T>(fn: () => Promise<T>): Promise<T> => {
  const run = chain.then(fn);
  chain = run.catch(() => undefined);
  return run;
};

function credentials(projectId: string): { pin: string; verifier: string } {
  const useProjectStore = require('./storeRefs').projectStoreRef();
  const { unlockedProjectPin } = require('./protectionState');
  const project = useProjectStore.getState().projects.find((p: any) => p.id === projectId);
  const pin: string | undefined = unlockedProjectPin(projectId);
  if (!project?.pinVerifier || !pin) throw new Error('Unlock this project first.');
  return { pin, verifier: project.pinVerifier };
}

const round = (v: number[]) => v.map(x => Math.round(x * 1e5) / 1e5);

async function writeFile(projectId: string, docs: VaultDoc[], key: { pin: string; verifier: string; mayCommit?:()=>boolean }): Promise<void> {
  const { pin, verifier, mayCommit=()=>true } = key;
  const plain = JSON.stringify({ v: 1, docs: docs.map(d => ({ ...d, chunks: d.chunks.map(c => ({ ...c, embedding: round(c.embedding) })) })) });
  const blob = await native().encryptProtectedItem('project', itemId(projectId), plain, pin, verifier);
  const api=native();
  if(!api.commitProtectedVaultFile)throw new Error('Update Atlantis to safely save encrypted document changes.');
  if(!mayCommit())throw new Error('The project locked while preparing the document change.');
  if(!await api.commitProtectedVaultFile(fileKey(projectId),blob))throw new Error('Could not commit the encrypted document vault.');
}

async function readFile(projectId: string, pin: string, verifier: string): Promise<VaultDoc[]> {
  if (!await RNFS.exists(filePath(projectId))) return [];
  const blob = await RNFS.readFile(filePath(projectId), 'utf8');
  const plain = await native().decryptProtectedItem('project', itemId(projectId), blob, pin, verifier);
  const parsed = parseRecord(plain, 'Protected documents');
  if (parsed?.v !== 1 || !Array.isArray(parsed.docs)) throw new Error('Protected documents are damaged.');
  return parsed.docs as VaultDoc[];
}

/** A close while encryption or disk I/O is pending must never re-expose the decrypted vault. */
async function commitOpenVault(projectId:string,{previous,next}:{previous:VaultDoc[];next:VaultDoc[]},key:{pin:string;verifier:string}) {
  const stillOpen=()=>open.get(projectId)===previous && require('./protectionState').unlockedProjectPin(projectId)===key.pin;
  await writeFile(projectId,next,{...key,mayCommit:stillOpen});
  if(stillOpen())open.set(projectId,next);
}
function nextTimestamp(previous:string):string {
  const prior=Date.parse(previous);
  return new Date(Math.max(Date.now(),Number.isFinite(prior)?prior+1:0)).toISOString();
}

const asRag = (projectId: string, d: VaultDoc): RagDocument => ({
  id: d.id, project_id: projectId, name: d.name, path: d.path, size: d.size, created_at: d.createdAt, enabled: d.enabled,
});

export const protectedVault = {
  isOpen: (projectId: string): boolean => open.has(projectId),

  /** Decrypts the project's documents into memory. Called when the project is unlocked. */
  async open(projectId: string, pin: string, verifier: string): Promise<void> {
    const epoch=lockEpoch;
    await serial(async () => {
      const docs = await readFile(projectId, pin, verifier);
      // The project may have re-locked while the file was being decrypted: keep nothing in memory then.
      const { unlockedProjectPin } = require('./protectionState');
      if (lockEpoch===epoch && unlockedProjectPin(projectId) === pin) open.set(projectId, docs);
    });
  },

  /** Forgets every decrypted document (the encrypted files stay). Called when projects re-lock. */
  closeAll(): void { lockEpoch++;open.clear(); },
  readEpoch():number{return lockEpoch;},

  list(projectId: string): RagDocument[] {
    return (open.get(projectId) ?? []).map(d => asRag(projectId, d)).sort((a, b) => b.created_at.localeCompare(a.created_at));
  },

  /** The exact text of a note written in Atlas, if this document is one. */
  noteText(docId: number): string | undefined {
    for (const docs of open.values()) {
      const d = docs.find(x => x.id === docId);
      if (d) return d.text;
    }
    return undefined;
  },

  /** Explicit document reading is independent of whether AI retrieval is enabled. */
  readText(projectId:string,docId:number):string {
    const doc=open.get(projectId)?.find(d=>d.id===docId);
    if(!doc)throw new Error('Document is unavailable in this project.');
    return doc.text??[...doc.chunks].sort((a,b)=>a.position-b.position).map(c=>c.content).join('\n');
  },

  ownerOf(docId: number): string | undefined {
    for (const [pid, docs] of open) if (docs.some(d => d.id === docId)) return pid;
    return undefined;
  },

  async addDocument(projectId: string, doc: NewVaultDoc): Promise<number> {
    return serial(async () => {
      const { pin, verifier } = credentials(projectId);
      const docs = open.get(projectId);
      if (!docs) throw new Error('This project\'s documents are not open. Lock and unlock the project, then try again.');
      const added: VaultDoc = { ...doc, id: newVaultDocId(), createdAt: new Date().toISOString(), enabled: 1 };
      const next = [...docs, added];
      await commitOpenVault(projectId,{previous:docs,next},{pin,verifier});
      return added.id;
    });
  },

  /** Replace one document without exposing plaintext, changing its ID, or re-enabling it. */
  async replaceDocument(projectId:string,expected:RagDocument,doc:NewVaultDoc):Promise<number>{
    return serial(async()=>{
      const key=credentials(projectId);
      const docs=open.get(projectId);
      const current=docs?.find(d=>d.id===expected.id);
      if(!docs||!current||expected.project_id!==projectId||current.path!==expected.path||current.name!==expected.name||current.createdAt!==expected.created_at||current.size!==expected.size)
        throw new Error('The original document changed or the project locked before replacement.');
      if(docs.some(d=>d.id!==current.id&&(d.name===doc.name||d.path===doc.path)))throw new Error('Another document already has this name or path.');
      if(!doc.chunks.length)throw new Error('The replacement has no indexed passages.');
      const updated:VaultDoc={...doc,id:current.id,createdAt:nextTimestamp(current.createdAt),enabled:current.enabled};
      await commitOpenVault(projectId,{previous:docs,next:docs.map(d=>d.id===current.id?updated:d)},key);
      return current.id;
    });
  },

  async setEnabled(docId: number, enabled: boolean): Promise<void> {
    await serial(async () => {
      const projectId = protectedVault.ownerOf(docId);
      if (!projectId) throw new Error('Unlock this project first.');
      const { pin, verifier } = credentials(projectId);
      const docs=open.get(projectId)!;
      const next = docs.map(d => (d.id === docId ? { ...d, enabled: enabled ? 1 : 0 } : d));
      await commitOpenVault(projectId,{previous:docs,next},{pin,verifier});
    });
  },

  /** Removes one document; resolves it so the caller can delete its on-phone copy. */
  async remove(docId: number): Promise<VaultDoc | undefined> {
    return serial(async () => {
      const projectId = protectedVault.ownerOf(docId);
      if (!projectId) throw new Error('Unlock this project first.');
      const { pin, verifier } = credentials(projectId);
      const docs = open.get(projectId)!;
      const gone = docs.find(d => d.id === docId);
      const next = docs.filter(d => d.id !== docId);
      await commitOpenVault(projectId,{previous:docs,next},{pin,verifier});
      return gone;
    });
  },

  /** Same shape as ragDatabase.getEmbeddingsByProject, from memory. Empty while locked. */
  getEmbeddingsByProject(projectId: string): VaultEmbeddingRow[] {
    const out: VaultEmbeddingRow[] = [];
    for (const d of open.get(projectId) ?? []) {
      if (!d.enabled) continue;
      d.chunks.forEach((c, i) => out.push({ chunk_rowid: i, doc_id: d.id, name: d.name, content: c.content, position: c.position, embedding: c.embedding }));
    }
    return out;
  },

  getChunksByProject(projectId: string, topK = 5) {
    const out: { doc_id: number; name: string; content: string; position: number; score: number }[] = [];
    for (const d of open.get(projectId) ?? []) {
      if (!d.enabled) continue;
      for (const c of d.chunks) out.push({ doc_id: d.id, name: d.name, content: c.content, position: c.position, score: 0 });
    }
    return out.sort((a, b) => a.position - b.position).slice(0, topK);
  },

  /** Writes documents moved in from rag.db (protecting a project that already has some) and proves they decrypt. */
  async seal(projectId: string, key: { pin: string; verifier: string }, docs: VaultDoc[]): Promise<void> {
    await serial(async () => {
      await writeFile(projectId, docs, key);
      const back = await readFile(projectId, key.pin, key.verifier);
      if (back.length !== docs.length) throw new Error('Protected document verification failed.');
    });
  },

  /** Decrypts everything (removing protection moves it back into rag.db). */
  readAll(projectId: string, pin: string, verifier: string): Promise<VaultDoc[]> {
    return serial(() => readFile(projectId, pin, verifier));
  },

  /** Erases the vault file, forgets it, and revokes its key. */
  async destroy(projectId: string, pin?: string, verifier?: string): Promise<void> {
    await serial(async () => {
      open.delete(projectId);
      await RNFS.unlink(filePath(projectId)).catch(() => undefined);
      if (pin && verifier) {
        await native().removeProtectedItemKey('project', itemId(projectId), pin, verifier).catch((e: unknown) => logger.warn('[Vault] could not revoke key', e));
      }
    });
  },
};

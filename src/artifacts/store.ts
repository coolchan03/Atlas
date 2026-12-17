import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { appendRevision, cleanLanguage, hydrateArtifacts, libraryWithinBudget, validateArtifactInput, type Artifact, type ArtifactFormat, type ArtifactSource } from './model';
import { localUniqueId } from '../utils/uniqueId';
import { assertPublicPin, registerArtifactReader, livePinScope } from '../pins/privacy';

interface ArtifactState {
  artifacts: Artifact[];
  create: (input: {title:string;format:ArtifactFormat;text:string;source?:ArtifactSource;language?:string}) => string;
  save: (id:string, expected:string, input:{title:string;text:string}) => void;
  remove: (id:string) => void;
}
function checkBudget(artifacts: Artifact[]) {
  if (!libraryWithinBudget(artifacts)) throw new Error('Artifact storage limit reached. Export and remove old artifacts before adding more.');
}
export const useArtifacts = create<ArtifactState>()(persist((set,get)=>({
  artifacts: [],
  create: input => {
    const checked = validateArtifactInput(input);
    let source: ArtifactSource | undefined;
    if (input.source) {
      assertPublicPin({id:input.source.messageId,conversationId:input.source.conversationId});
      const chat = livePinScope().conversations.find(c=>c.id===input.source?.conversationId);
      source = {...input.source,projectId:chat?.projectId ?? undefined};
    }
    const id = localUniqueId('artifact');
    const artifact: Artifact = {id,title:checked.title,format:checked.format,source,revisions:[{id:localUniqueId('revision'),text:checked.text,createdAt:Date.now()}]};
    const language = checked.format === 'code' ? cleanLanguage(input.language) : undefined;
    if (language) artifact.language = language;
    const artifacts = [artifact,...get().artifacts];
    checkBudget(artifacts); set({artifacts}); return id;
  },
  save: (id,expected,input) => {
    const old = get().artifacts.find(a=>a.id===id);
    if (!old) throw new Error('Artifact no longer exists.');
    const updated = appendRevision(old,expected,{id:localUniqueId('revision'),text:input.text,createdAt:Date.now(),title:input.title});
    if (old === updated) return;
    const artifacts = [updated,...get().artifacts.filter(a=>a.id!==id)];
    checkBudget(artifacts); set({artifacts});
  },
  remove: id => set(s=>({artifacts:s.artifacts.filter(a=>a.id!==id)})),
}),{
  name:'atlas-artifacts',
  storage:createJSONStorage(()=>AsyncStorage),
  partialize:s=>({artifacts:s.artifacts}),
  merge:(saved,current)=>({...current,artifacts:hydrateArtifacts((saved as Partial<ArtifactState>|undefined)?.artifacts)}),
}));
registerArtifactReader(()=>useArtifacts.getState().artifacts.flatMap(a=>a.source ? [a.source] : []),()=>useArtifacts.persist.hasHydrated());

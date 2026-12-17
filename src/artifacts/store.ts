import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { appendRevision, cleanFolder, cleanLanguage, hydrateArtifacts, libraryWithinBudget, validateArtifactInput, type Artifact, type ArtifactFormat, type ArtifactSource } from './model';
import { localUniqueId } from '../utils/uniqueId';
import { assertPublicPin, registerArtifactReader, livePinScope } from '../pins/privacy';

interface ArtifactState {
  artifacts: Artifact[];
  create: (input: {title:string;format:ArtifactFormat;text:string;source?:ArtifactSource;language?:string;folder?:string}) => string;
  save: (id:string, expected:string, input:{title:string;text:string}) => void;
  remove: (id:string) => void;
  /** Renames without adding a version: the text is unchanged. */
  rename: (id:string, title:string) => void;
  /** Moves into a folder ('' or undefined for the top of the library). */
  move: (id:string, folder?:string) => void;
  /** A separate copy of the latest version, in the same folder and project; returns its id. */
  duplicate: (id:string) => string;
  /** Sets a code file's language (colouring and export type) without adding a version. */
  setLanguage: (id:string, language?:string) => void;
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
    const folder = cleanFolder(input.folder);
    if (folder) artifact.folder = folder;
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
  rename: (id,title) => {
    const old = get().artifacts.find(a=>a.id===id);
    if (!old) throw new Error('Artifact no longer exists.');
    const checked = validateArtifactInput({title,format:old.format,text:old.revisions.at(-1)?.text ?? ''});
    if (checked.title === old.title) return;
    set({artifacts:get().artifacts.map(a=>a.id===id?{...a,title:checked.title}:a)});
  },
  move: (id,folder) => {
    const clean = cleanFolder(folder);
    if (folder?.trim() && !clean) throw new Error('Use a folder name of up to 40 characters, and at most 3 levels.');
    set({artifacts:get().artifacts.map(a=>{
      if (a.id!==id) return a;
      const {folder:_old,...rest} = a;
      return clean ? {...rest,folder:clean} : rest;
    })});
  },
  duplicate: id => {
    const old = get().artifacts.find(a=>a.id===id);
    if (!old) throw new Error('Artifact no longer exists.');
    const title = `${old.title.slice(0,93)} (copy)`;
    const copy: Artifact = {id:localUniqueId('artifact'),title,format:old.format,revisions:[{id:localUniqueId('revision'),text:old.revisions.at(-1)?.text ?? '',createdAt:Date.now()}]};
    if (old.language) copy.language = old.language;
    if (old.folder) copy.folder = old.folder;
    // The copy stays with the same chat and project, so a project's files (and a protected project's isolation) include it.
    if (old.source) copy.source = {...old.source};
    const artifacts = [copy,...get().artifacts];
    checkBudget(artifacts); set({artifacts}); return copy.id;
  },
  setLanguage: (id,language) => set({artifacts:get().artifacts.map(a=>{
    if (a.id!==id || a.format!=='code') return a;
    const {language:_old,...rest} = a;
    const clean = cleanLanguage(language);
    return clean ? {...rest,language:clean} : rest;
  })}),
}),{
  name:'atlas-artifacts',
  storage:createJSONStorage(()=>AsyncStorage),
  partialize:s=>({artifacts:s.artifacts}),
  merge:(saved,current)=>({...current,artifacts:hydrateArtifacts((saved as Partial<ArtifactState>|undefined)?.artifacts)}),
}));
registerArtifactReader(()=>useArtifacts.getState().artifacts.flatMap(a=>a.source ? [a.source] : []),()=>useArtifacts.persist.hasHydrated());

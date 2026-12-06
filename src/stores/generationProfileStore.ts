import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { captureProfile, hydrateProfiles, profileName, settingsForProfile, type GenerationProfile } from '../services/generationProfiles';
import { localUniqueId } from '../utils/uniqueId';
import { useAppStore } from './appStore';
import { useRemoteServerStore } from './remoteServerStore';
import { generationSession } from '../services/generationSession';
type State = {
  profiles: GenerationProfile[];
  saveCurrent: (name:string, replaceId?:string) => string;
  rename: (id:string,name:string) => void;
  apply: (id:string) => void;
  remove: (id:string) => void;
};
function selectedLocal() {
  const {activeModelId,downloadedModels,settings,modelMaxContext,isLoadingModel} = useAppStore.getState();
  const remote = useRemoteServerStore.getState();
  if (remote.activeServerId && remote.activeRemoteTextModelId) throw new Error('Profiles apply to installed local text models only.');
  const model = downloadedModels.find(m=>m.id===activeModelId);
  if (!model) throw new Error('Select an installed text model first.');
  if (isLoadingModel || generationSession.getConversationId()) throw new Error('Finish the current model load or conversation turn first.');
  return {model,settings,modelMaxContext};
}
function uniqueName(profiles:GenerationProfile[], p:GenerationProfile) {
  if (profiles.some(x=>x.id!==p.id && x.modelId===p.modelId && x.name.toLowerCase()===p.name.toLowerCase())) throw new Error('This model already has a profile with that name.');
}
export const useGenerationProfiles = create<State>()(persist((set,get)=>({
  profiles:[],
  saveCurrent:(name,replaceId)=>{
    const {model,settings}=selectedLocal();
    const old=replaceId ? get().profiles.find(p=>p.id===replaceId) : undefined;
    if (replaceId && (!old || old.modelId!==model.id || old.engine!==model.engine)) throw new Error('That profile no longer belongs to the selected model.');
    if (!old && get().profiles.length>=100) throw new Error('Delete an unused profile before creating another.');
    const p=captureProfile({id:old?.id ?? localUniqueId('gen-profile'),name,model,settings,now:Date.now(),createdAt:old?.createdAt});
    uniqueName(get().profiles,p);
    set(s=>({profiles:[p,...s.profiles.filter(x=>x.id!==p.id)]}));
    return p.id;
  },
  rename:(id,name)=>{
    const old=get().profiles.find(x=>x.id===id);
    if (!old) throw new Error('Profile not found.');
    const p={...old,name:profileName(name),updatedAt:Date.now()};
    uniqueName(get().profiles,p);
    set(s=>({profiles:s.profiles.map(x=>x.id===id?p:x)}));
  },
  apply:id=>{
    const p=get().profiles.find(x=>x.id===id);
    if (!p) throw new Error('Profile not found.');
    const {model,modelMaxContext}=selectedLocal();
    useAppStore.getState().updateSettings(settingsForProfile(p,model,modelMaxContext));
  },
  remove:id=>set(s=>({profiles:s.profiles.filter(p=>p.id!==id)})),
}),{
  name:'atlas-generation-profiles',
  storage:createJSONStorage(()=>AsyncStorage),
  partialize:s=>({profiles:s.profiles}),
  merge:(saved,current)=>({...current,profiles:hydrateProfiles((saved as {profiles?:unknown}|undefined)?.profiles)}),
}));

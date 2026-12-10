import { useAppStore } from '../stores/appStore';
import { runBackgroundJob } from '../services/llmJobQueue';
import { activeModelService } from '../services/activeModelService';
import { llmService } from '../services/llm';
import { liteRTService } from '../services/litert';
import type { Ask } from './engine';

export function defaultRoundtableModel(): string {
  const {activeModelId,lastTextModelId,downloadedModels}=useAppStore.getState();
  const available=(id:string|null|undefined)=>!!id&&downloadedModels.some(m=>m.id===id);
  const id=available(activeModelId)?activeModelId:available(lastTextModelId)?lastTextModelId:downloadedModels[0]?.id;
  if(!id)throw new Error('Download a local text model before starting a roundtable.');
  return id;
}

export function createLocalRoundtable(defaultId:string,shouldStop:()=>boolean) {
  let requested=defaultId;
  let used:string|undefined;
  const selection=useAppStore.getState().activeModelId;
  const original=useAppStore.getState().loadedTextModelId;
  // Changing roles selects the next model, but loading happens inside the queued call.
  // Every retry checks the actual loaded engine; the UI's chosen model never changes.
  const useModel=async(id:string|null)=>{requested=id??defaultId;};
  const ask:Ask=(system,user)=>runBackgroundJob(async()=>{
    if(shouldStop())throw new Error('Roundtable stopped.');
    const target=requested;
    const model=useAppStore.getState().downloadedModels.find(m=>m.id===target);
    if(!model)throw new Error('A selected role model is no longer downloaded. Choose another model for this roundtable.');
    await activeModelService.loadTextModel(target,undefined,{preserveSelection:true});
    const ready=model.engine==='litert'?liteRTService.isModelLoaded():llmService.isModelLoaded();
    if(!ready||useAppStore.getState().loadedTextModelId!==target)throw new Error('The requested role model did not load.');
    if(shouldStop())throw new Error('Roundtable stopped.');
    const answer=model.engine==='litert'
      ? await liteRTService.generateToolSelection(system,user)
      : await llmService.generateResponse([{id:'rt-system',role:'system',content:system,timestamp:0},{id:'rt-user',role:'user',content:user,timestamp:0}],{disableThinking:true});
    used=target;
    return answer;
  },{label:'Roundtable local model',maxWaitMs:10*60_000,shouldStop});
  const restore=async()=>{
    // Do not overwrite a model selection made by the person during the session.
    if(!original||useAppStore.getState().activeModelId!==selection||useAppStore.getState().loadedTextModelId===original)return;
    await runBackgroundJob(async()=>{
      const state=useAppStore.getState();
      if(state.activeModelId===selection&&state.downloadedModels.some(m=>m.id===original))await activeModelService.loadTextModel(original,undefined,{preserveSelection:true});
    },{label:'Restore roundtable model',maxWaitMs:10*60_000});
  };
  return {ask,useModel,modelUsed:()=>used,restore};
}

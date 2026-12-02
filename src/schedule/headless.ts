import {AppState,NativeModules,Platform} from 'react-native';
import {useAppStore,useAuthStore,useChatStore,useRemoteServerStore} from '../stores';
import {useSchedule} from './store';
import {runDueTasks} from './runner';
import {useLowPower} from '../atlasTools/lowPowerState';
import {runAutomaticBackup,useAutomaticBackup} from '../atlasTools/automaticBackup';
import type {ConditionState} from './conditions';
import {withLocalBackground} from '../services/backgroundWork';

type Kind='tasks'|'backup';
type Bridge={configure(kind:Kind,on:boolean):Promise<boolean>;enabled(kind:Kind):Promise<boolean>;valid(token:string,kind:Kind):Promise<boolean>;complete(token:string):Promise<boolean>};
const bridge=():Bridge|undefined=>Platform.OS==='android'?NativeModules.AtlasBackgroundScheduler:undefined;
export const backgroundSchedulerAvailable=()=>!!bridge()?.configure;
export async function configureBackgroundWork(kind:Kind,on:boolean):Promise<void>{
  const native=bridge();if(!native)throw new Error('Background scheduling is unavailable on this device.');
  await native.configure(kind,on);
}
export const backgroundWorkEnabled=async(kind:Kind):Promise<boolean>=>!!(await bridge()?.enabled(kind));
type Input={token:string;tasks:boolean;backup:boolean;battery:number;charging:boolean;hot:boolean};
async function hydrate(store:{hasHydrated:()=>boolean;rehydrate:()=>Promise<void>|void}){
  if(!store.hasHydrated())await store.rehydrate();
  if(!store.hasHydrated())throw new Error('Storage unavailable.');
}
/** Invoked by WorkManager with no mounted React screen. No model or backup work before hydration and opt-in checks. */
export async function runHeadlessSchedule(input:Input):Promise<void>{
  const native=bridge();if(!native||!input||typeof input.token!=='string')return;
  const allowed=async(kind:Kind)=>{
    if(AppState.currentState==='active'||useAuthStore.getState().isEnabled)return false;
    return native.valid(input.token,kind);
  };
  try{
    await hydrate(useAuthStore.persist);
    // PIN-protected apps deliberately remain closed until the user unlocks them.
    if(useAuthStore.getState().isEnabled||AppState.currentState==='active')return;
    if(input.backup&&await allowed('backup')){
      await hydrate(useAutomaticBackup.persist);
      await runAutomaticBackup(false,()=>allowed('backup'));
    }
    if(input.tasks&&await allowed('tasks')){
      await Promise.all([hydrate(useSchedule.persist),hydrate(useAppStore.persist),hydrate(useChatStore.persist),hydrate(useRemoteServerStore.persist),hydrate(useLowPower.persist)]);
      // Closed-app jobs are local-only, and never use a remote provider or an unhydrated preference.
      const guard=async()=>!(useRemoteServerStore.getState().activeRemoteTextModelId)&&await allowed('tasks');
      if(!await guard())return;
      const state:ConditionState={battery:Number.isFinite(input.battery)&&input.battery>=0&&input.battery<=100?input.battery:null,charging:input.charging===true,threshold:useLowPower.getState().threshold,hot:input.hot===true};
      if(state.hot)return;
      await withLocalBackground(()=>runDueTasks(Date.now(),{guard,conditionState:state,headless:true,maxRuns:1}));
    }
  }finally{await native.complete(input.token).catch(()=>undefined);}
}

import { captureProfile, hydrateProfiles, settingsForProfile } from '../../src/services/generationProfiles';
const model={id:'qwen',engine:'llama' as const};
const settings={temperature:0.4,topP:0.8,repeatPenalty:1.15,maxTokens:512,contextLength:4096,thinkingEnabled:true,contextMode:'manual' as const,backendUserChosen:true,inferenceBackend:'vulkan' as const};
const profile=()=>captureProfile({id:'p',name:'Focused',model,settings,now:1});
it('snapshots only text generation choices and refuses to apply to another model or excessive context',()=>{
 const p=profile();
 expect(p.values).toMatchObject({temperature:0.4,maxTokens:512,contextLength:4096});
 expect(p.values).not.toHaveProperty('inferenceBackend');
 expect(p.values).not.toHaveProperty('backendUserChosen');
 expect(settingsForProfile(p,model,8192)).toEqual(p.values);
 expect(()=>settingsForProfile(p,model,2048)).toThrow(/larger/);
 expect(()=>settingsForProfile(p,{id:'other',engine:'llama'})).toThrow(/owns/);
});
it('sanitizes corrupt, duplicate and cross-engine profiles on hydration',()=>{
 const p=profile();
 expect(hydrateProfiles([p,p,null,{...p,id:'bad',values:{...p.values,temperature:Infinity}},{...p,id:'bad2',engine:'litert'}])).toEqual([p]);
 expect(()=>captureProfile({id:'p',name:'',model,settings,now:1})).toThrow(/name/);
});
it('captures LiteRT independently and does not set backend',()=>{
 const m={id:'lite',engine:'litert' as const};
 const p=captureProfile({id:'b',name:'Lite',model:m,settings:{liteRTTemperature:0.6,liteRTTopP:0.9,liteRTMaxTokens:4096,liteRTBackend:'npu'},now:2});
 expect(settingsForProfile(p,m)).toMatchObject({liteRTMaxTokens:4096});
 expect(settingsForProfile(p,m)).not.toHaveProperty('liteRTBackend');
});

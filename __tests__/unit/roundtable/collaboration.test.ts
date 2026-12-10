import {advance,newSession} from '../../../src/roundtable/engine';
import {formatById} from '../../../src/roundtable/formats';
it('combines independently routed roles, records the actual model and checkpoints each finished turn',async()=>{
 const f=formatById('collaborate')!;
 const session=newSession(f,{topic:'Review the plan',rounds:1,roleModels:{planner:'small',solver:'large',reviewer:'review'}});
 let model:string|null=null;
 const used:string[]=[];
 const checkpoint=jest.fn();
 const result=await advance(session,{useModel:async id=>{model=id;},modelUsed:()=>model??'default',ask:async()=>{used.push(model??'default');return 'A careful answer.';},onUpdate:checkpoint});
 expect(result.status).toBe('done');
 expect(result.turns.map(t=>t.modelId)).toEqual(['small','large','review','default']);
 expect(checkpoint).toHaveBeenCalledTimes(4);
 expect(used).toEqual(['small','large','review','default']);
 expect(model).toBeNull();
});
it('does not keep an interrupted turn as completed',async()=>{
 const f=formatById('collaborate')!;
 let stopped=false;
 const result=await advance(newSession(f,{topic:'Test',rounds:1}),{shouldStop:()=>stopped,ask:async()=>{stopped=true;throw new Error('stop');}});
 expect(result.status).toBe('stopped');expect(result.turns).toHaveLength(0);
});

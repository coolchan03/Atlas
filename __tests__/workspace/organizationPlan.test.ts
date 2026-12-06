import {organizePlan,validWorkspaceName} from '../../src/workspace/organizationPlan';
describe('workspace organization',()=>{
  it('classifies files without changing names or sizes',()=>{
    expect(organizePlan([{name:'invoice.PDF',size:10},{name:'accounts.csv',size:20},{name:'misc',size:0}])).toEqual([{name:'invoice.PDF',size:10,category:'Documents'},{name:'accounts.csv',size:20,category:'Data'},{name:'misc',size:0,category:'Other'}]);
  });
  it('rejects escape paths, invalid sizes, duplicates and excessive batches',()=>{
    for(const name of ['../private','a/b','a\\b','.hidden','..','']) expect(validWorkspaceName(name)).toBe(false);
    expect(()=>organizePlan([{name:'x',size:-1}])).toThrow();
    expect(()=>organizePlan([{name:'x',size:1},{name:'X',size:2}])).toThrow();
    expect(()=>organizePlan([{name:'huge',size:513*1024*1024}])).toThrow();
  });
});

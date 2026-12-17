import { lineChanges } from '../utils/lineChanges';

export type RevisionChange={kind:'added'|'removed';line:string};
export type RevisionComparison={changes:RevisionChange[];added:number;removed:number;exact:boolean;truncated:boolean};
/** Max matched cells for an exact line diff; larger changes are shown as a replaced region. */
const EXACT_CELLS=250000;
/** Exact bounded line diff for small revisions; a marked replacement region for large ones. Shared core: utils/lineChanges. */
export function compareRevisions(before:string,after:string):RevisionComparison {
  if(before===after)return {changes:[],added:0,removed:0,exact:true,truncated:false};
  const split=(s:string)=>s.length?s.replace(/\r\n/g,'\n').split('\n'):[];
  const diff=lineChanges(split(before),split(after),(x,y)=>(x+1)*(y+1)<=EXACT_CELLS);
  const changes:RevisionChange[]=[];
  let added=0,removed=0,chars=0;
  for(const c of diff.changes){
    if(c.kind==='added')added++;else removed++;
    if(changes.length<200&&chars+c.line.length<=24000){changes.push(c);chars+=c.line.length;}
  }
  return {changes,added,removed,exact:diff.exact,truncated:changes.length<added+removed};
}

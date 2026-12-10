import {cosineScorer,topByScore} from './vectorMath';
import type {RagSearchResult,StoredEmbedding} from './database';
export type EmbeddingRow=Omit<StoredEmbedding,'embedding'>&{embedding:ArrayLike<number>};
export type PageRow=EmbeddingRow&{scanId:number};
const PAGE=128;
interface Options {
  query:ArrayLike<number>;limit:number;include?:(name:string)=>boolean;
  page:(after:number,limit:number)=>PageRow[];
  stillValid:()=>boolean;
  yieldControl?:()=>Promise<void>;
}
export function rankEmbeddingRows(rows:readonly EmbeddingRow[],query:ArrayLike<number>,{limit,include}:{limit:number;include?:(name:string)=>boolean}):RagSearchResult[]{
  const score=cosineScorer(query,true);
  return topByScore(include?rows.filter(row=>include(row.name)):rows,row=>score(row.embedding),limit)
    .map(({item,score:s})=>({doc_id:item.doc_id,name:item.name,content:item.content,position:item.position,score:s}));
}
export function mergeEmbeddingRanks(best:RagSearchResult[],incoming:RagSearchResult[],limit:number):RagSearchResult[]{
  return topByScore([...best,...incoming],row=>row.score,limit).map(r=>r.item);
}
/** Read every enabled embedding in bounded batches. Never return a mixed or stale index snapshot. */
export async function rankEmbeddingPages(options:Options):Promise<RagSearchResult[]>{
  const {query,limit,include,page,stillValid}=options;
  const yieldControl=options.yieldControl??(()=>new Promise<void>(resolve=>setTimeout(resolve,0)));
  let after=0,best:RagSearchResult[]=[];
  for(;;){
    if(!stillValid())throw new Error('The knowledge index changed during search. Retry.');
    const rows=page(after,PAGE);
    if(rows.length>PAGE)throw new Error('Embedding page exceeded its limit.');
    for(const row of rows){
      if(!Number.isSafeInteger(row.scanId)||row.scanId<=after)throw new Error('Invalid embedding page order.');
      after=row.scanId;
    }
    best=mergeEmbeddingRanks(best,rankEmbeddingRows(rows,query,{limit,include}),limit);
    if(rows.length<PAGE)break;
    await yieldControl();
  }
  if(!stillValid())throw new Error('The knowledge index changed during search. Retry.');
  return best;
}

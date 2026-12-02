import { claimSentences, conflictReason, tokens } from './claimText';

export interface ArchiveReport { id:string; q:string; text:string; at:number; status:string }
export interface HistoryClaim { reportId:string; question:string; at:number; text:string }
export interface HistoryConflict { a:HistoryClaim; b:HistoryClaim; reason:string }
export interface HistoryReview { reports:number; claims:number; comparisons:number; limited:boolean; stopped:boolean; conflicts:HistoryConflict[] }
interface ArchiveReader { count():number; page(limit:number,offset:number):ArchiveReport[] }
interface ScanOptions { stop?:()=>boolean; progress?:(review:HistoryReview)=>void; yieldControl?:()=>Promise<void>; maxReports?:number }
const REPORT_LIMIT=2500;
const PAIR_LIMIT=100;
const COMPARISON_LIMIT=250000;
const PER_CLAIM_LIMIT=300;
const delay=()=>new Promise<void>(resolve=>setTimeout(resolve,0));
const reportLimit=(total:number,max?:number)=>Math.min(total,max??REPORT_LIMIT,REPORT_LIMIT);

function words(text:string):string[] {
  return [...new Set(tokens(text).filter(t=>!/\d/.test(t)))];
}
function cleanClaim(text:string):string {
  return text.replace(/\[\d+\]/g,'').replace(/\s+/g,' ').trim();
}
function rankMatches(index:Map<string,number[]>, terms:string[]):number[] {
  const hits=new Map<number,number>();
  for(const term of terms){
    const posting=index.get(term);
    if(!posting)continue;
    for(const i of posting)hits.set(i,(hits.get(i)??0)+1);
  }
  return [...hits].filter(([,count])=>count>=2).sort((a,b)=>b[1]-a[1]).map(([i])=>i);
}

/** Read-only review of archived reports for one subject. Results are heuristic, never a verdict. */
export async function reviewReportHistory(reader:ArchiveReader,opts:ScanOptions={}):Promise<HistoryReview>{
  const total=reader.count();
  const limit=reportLimit(total,opts.maxReports);
  const result:HistoryReview={reports:0,claims:0,comparisons:0,limited:limit<total,stopped:false,conflicts:[]};
  const claims:HistoryClaim[]=[];
  const index=new Map<string,number[]>();
  const seen=new Set<string>();
  for(let offset=0;offset<limit;){
    if(opts.stop?.()){result.stopped=true;break;}
    const batch=reader.page(Math.min(25,limit-offset),offset);
    if(!batch.length){result.limited=result.reports<total;break;}
    for(const report of batch){
      if(opts.stop?.()){result.stopped=true;break;}
      if(seen.has(report.id)){result.limited=true;continue;}
      seen.add(report.id);
      result.reports++;
      if(report.status==='fail')continue;
      for(const sentence of claimSentences(report.text)){
        const text=cleanClaim(sentence);
        const terms=words(text);
        if(terms.length<2)continue;
        const next={reportId:report.id,question:report.q,at:report.at,text};
        const candidates=rankMatches(index,terms).filter(i=>claims[i].reportId!==report.id);
        if(candidates.length>PER_CLAIM_LIMIT)result.limited=true;
        for(const i of candidates.slice(0,PER_CLAIM_LIMIT)){
          if(result.comparisons>=COMPARISON_LIMIT){result.limited=true;break;}
          result.comparisons++;
          const prior=claims[i];
          const reason=conflictReason(text,prior.text);
          if(reason){
            if(result.conflicts.length<PAIR_LIMIT)result.conflicts.push({a:prior,b:next,reason});
            else result.limited=true;
          }
        }
        for(const term of terms){
          const list=index.get(term)??[];
          list.push(claims.length);
          index.set(term,list);
        }
        claims.push(next);
      }
      result.claims=claims.length;
    }
    offset+=batch.length;
    opts.progress?.({...result,conflicts:[...result.conflicts]});
    if(result.stopped)break;
    if(result.comparisons>=COMPARISON_LIMIT){result.limited=true;break;}
    await (opts.yieldControl??delay)();
  }
  return result;
}

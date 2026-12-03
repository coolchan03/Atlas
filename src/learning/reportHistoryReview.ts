import { claimSentences, conflictReason, historyCandidateTerms } from './claimText';

export interface ArchiveReport { id:string; q:string; text:string; at:number; status:string }
export interface HistoryClaim { reportId:string; question:string; at:number; text:string }
export interface HistoryConflict { a:HistoryClaim; b:HistoryClaim; reason:string }
export interface HistoryReview { reports:number; claims:number; comparisons:number; limited:boolean; stopped:boolean; conflicts:HistoryConflict[]; more:boolean }
interface ArchiveReader { count():number; page(limit:number,offset:number):ArchiveReport[] }
interface ScanOptions { stop?:()=>boolean; progress?:(review:HistoryReview)=>void; yieldControl?:()=>Promise<void>; maxReports?:number }
const REPORT_LIMIT=2500;
const PAIR_LIMIT=100;
const COMPARISON_LIMIT=250000;
const CLAIM_LIMIT=100000;
const PER_CLAIM_LIMIT=300;
const delay=()=>new Promise<void>(resolve=>setTimeout(resolve,0));

function cleanClaim(text:string):string {
  return text.replace(/\[\d+\]/g,'').replace(/\s+/g,' ').trim();
}
function rankMatches(index:Map<string,number[]>,terms:string[]):number[]{
  const hits=new Map<number,number>();
  for(const term of terms){
    for(const i of index.get(term)??[])hits.set(i,(hits.get(i)??0)+1);
  }
  return [...hits].filter(([,count])=>count>=2).sort((a,b)=>b[1]-a[1]).map(([i])=>i);
}
function sameReport(a:ArchiveReport|undefined,b:ArchiveReport):boolean{
  return !!a&&a.id===b.id&&a.at===b.at&&a.text===b.text&&a.status===b.status&&a.q===b.q;
}

/** Continue without throwing away earlier comparisons. This session is in memory, never a second persisted copy of private reports. */
export function createHistoryReviewSession(reader:ArchiveReader){
  const total=reader.count();
  let offset=0,active=false,omissions=false,done=false;
  let last:ArchiveReport|undefined;
  const result:HistoryReview={reports:0,claims:0,comparisons:0,limited:false,stopped:false,conflicts:[],more:total>0};
  const claims:HistoryClaim[]=[];
  const index=new Map<string,number[]>();
  const seen=new Set<string>();
  const snapshot=():HistoryReview=>({...result,more:!done&&offset<total,limited:omissions||offset<total,conflicts:[...result.conflicts]});
  function checkArchive(){
    if(reader.count()!==total||(last&&!sameReport(reader.page(1,offset-1)[0],last)))throw new Error('Report archive changed. Start a new conflict scan.');
  }
  function addReport(report:ArchiveReport){
    if(seen.has(report.id))throw new Error('Report archive changed. Start a new conflict scan.');
    seen.add(report.id);
    result.reports++;
    if(report.status==='fail')return;
    for(const sentence of claimSentences(report.text)){
      if(claims.length>=CLAIM_LIMIT){omissions=true;done=true;break;}
      const text=cleanClaim(sentence);
      const terms=historyCandidateTerms(text);
      if(terms.length<2)continue;
      const next={reportId:report.id,question:report.q,at:report.at,text};
      const candidates=rankMatches(index,terms).filter(i=>claims[i].reportId!==report.id);
      if(candidates.length>PER_CLAIM_LIMIT)omissions=true;
      for(const i of candidates.slice(0,PER_CLAIM_LIMIT)){
        result.comparisons++;
        const prior=claims[i];
        const reason=conflictReason(text,prior.text);
        if(!reason)continue;
        if(result.conflicts.length<PAIR_LIMIT)result.conflicts.push({a:prior,b:next,reason});
        else omissions=true;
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
  async function run(opts:ScanOptions={}):Promise<HistoryReview>{
    if(active)throw new Error('A conflict scan is already running.');
    active=true;
    result.stopped=false;
    const limit=Math.min(total,offset+Math.max(0,Math.min(opts.maxReports??REPORT_LIMIT,REPORT_LIMIT)));
    const comparisonStart=result.comparisons;
    try{
      checkArchive();
      while(!done&&offset<limit&&result.comparisons-comparisonStart<COMPARISON_LIMIT){
        if(opts.stop?.()){result.stopped=true;break;}
        const batch=reader.page(Math.min(25,limit-offset),offset);
        if(!batch.length)throw new Error('Report archive changed. Start a new conflict scan.');
        for(const report of batch){
          if(opts.stop?.()){result.stopped=true;break;}
          if(done||result.comparisons-comparisonStart>=COMPARISON_LIMIT)break;
          addReport(report);
          last=report;
          offset++;
        }
        opts.progress?.(snapshot());
        if(result.stopped||done||offset>=limit||result.comparisons-comparisonStart>=COMPARISON_LIMIT)break;
        await (opts.yieldControl??delay)();
        checkArchive();
      }
      checkArchive();
      if(offset>=total)done=true;
      return snapshot();
    }finally{active=false;}
  }
  return {run,snapshot};
}

/** Read-only review of archived reports for one subject. Results are heuristic, never a verdict. */
export async function reviewReportHistory(reader:ArchiveReader,opts:ScanOptions={}):Promise<HistoryReview>{
  return createHistoryReviewSession(reader).run(opts);
}

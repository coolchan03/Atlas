import { claimSentences, conflictReason, historyCandidateTerms } from './claimText';
import {sha256} from 'js-sha256';

export interface ArchiveReport { id:string; q:string; text:string; at:number; status:string }
export interface HistoryClaim { reportId:string; question:string; at:number; text:string }
export interface HistoryConflict { a:HistoryClaim; b:HistoryClaim; reason:string }
export interface HistoryReview { reports:number; claims:number; comparisons:number; limited:boolean; stopped:boolean; conflicts:HistoryConflict[]; more:boolean }
interface ArchiveReader { count():number; page(limit:number,offset:number):ArchiveReport[] }
export interface HistoryCheckpoint {version:1;total:number;offset:number;digest:string;claims:number;comparisons:number;omissions:boolean;done:boolean;pairs:[number,number][]}
interface ScanOptions { stop?:()=>boolean; progress?:(review:HistoryReview)=>void; yieldControl?:()=>Promise<void>; maxReports?:number;save?:(checkpoint:HistoryCheckpoint)=>Promise<void> }
const REPORT_LIMIT=2500;
const PAIR_LIMIT=100;
const COMPARISON_LIMIT=250000;
const CLAIM_LIMIT=100000;
const PER_CLAIM_LIMIT=300;
const delay=()=>new Promise<void>(resolve=>setTimeout(resolve,0));
const initialDigest=sha256('atlas-history-review-v1');
function nextDigest(prior:string,report:ArchiveReport):string{return sha256(`${prior}|${JSON.stringify([report.id,report.at,report.status,report.q,report.text])}`);}
const integer=(n:unknown,max:number):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<=max;
export function validHistoryCheckpoint(value:unknown):value is HistoryCheckpoint{
  if(!value||typeof value!=='object')return false;
  const c=value as HistoryCheckpoint;
  return c.version===1&&integer(c.total,1e8)&&integer(c.offset,c.total)&&typeof c.digest==='string'&&/^[a-f0-9]{64}$/.test(c.digest)&&integer(c.claims,CLAIM_LIMIT)&&integer(c.comparisons,CLAIM_LIMIT*PER_CLAIM_LIMIT)&&typeof c.omissions==='boolean'&&typeof c.done==='boolean'&&Array.isArray(c.pairs)&&c.pairs.length<=PAIR_LIMIT&&c.pairs.every(p=>Array.isArray(p)&&p.length===2&&integer(p[0],c.claims-1)&&integer(p[1],c.claims-1)&&p[0]<p[1]);
}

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
  let offset=0,active=false,omissions=false,done=false,digest=initialDigest;
  const pairs:[number,number][]=[];
  let last:ArchiveReport|undefined;
  const result:HistoryReview={reports:0,claims:0,comparisons:0,limited:false,stopped:false,conflicts:[],more:total>0};
  const claims:HistoryClaim[]=[];
  const index=new Map<string,number[]>();
  const seen=new Set<string>();
  const snapshot=():HistoryReview=>({...result,more:!done&&offset<total,limited:omissions||offset<total,conflicts:[...result.conflicts]});
  function checkArchive(){
    if(reader.count()!==total||(last&&!sameReport(reader.page(1,offset-1)[0],last)))throw new Error('Report archive changed. Start a new conflict scan.');
  }
  const checkpoint=():HistoryCheckpoint=>({version:1,total,offset,digest,claims:claims.length,comparisons:result.comparisons,omissions,done,pairs:pairs.map(p=>[...p])});
  function addReport(report:ArchiveReport,compare=true){
    if(seen.has(report.id))throw new Error('Report archive changed. Start a new conflict scan.');
    seen.add(report.id);
    digest=nextDigest(digest,report);
    result.reports++;
    if(report.status==='fail')return;
    for(const sentence of claimSentences(report.text)){
      if(claims.length>=CLAIM_LIMIT){omissions=true;done=true;break;}
      const text=cleanClaim(sentence);
      const terms=historyCandidateTerms(text);
      if(terms.length<2)continue;
      const next={reportId:report.id,question:report.q,at:report.at,text};
      const candidates=compare?rankMatches(index,terms).filter(i=>claims[i].reportId!==report.id):[];
      if(candidates.length>PER_CLAIM_LIMIT)omissions=true;
      for(const i of candidates.slice(0,PER_CLAIM_LIMIT)){
        result.comparisons++;
        const prior=claims[i];
        const reason=conflictReason(text,prior.text);
        if(!reason)continue;
        if(result.conflicts.length<PAIR_LIMIT){pairs.push([i,claims.length]);result.conflicts.push({a:prior,b:next,reason});}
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
  /** Rebuild only the term index; the saved prefix digest proves the reports and claim ordering are identical. */
  async function restore(saved:HistoryCheckpoint,opts:{stop?:()=>boolean;yieldControl?:()=>Promise<void>}={}):Promise<void>{
    if(active||offset||!validHistoryCheckpoint(saved)||saved.total!==total)throw new Error('Saved review is no longer compatible with the report archive.');
    active=true;
    try{
      while(offset<saved.offset){
        if(opts.stop?.())throw new Error('Restoring review paused.');
        const batch=reader.page(Math.min(25,saved.offset-offset),offset);
        if(!batch.length||batch.length>saved.offset-offset)throw new Error('Report archive changed. Start a new conflict scan.');
        for(const report of batch){addReport(report,false);last=report;offset++;}
        await (opts.yieldControl??delay)();
        checkArchive();
      }
      if(digest!==saved.digest||claims.length!==saved.claims)throw new Error('Report archive changed. Start a new conflict scan.');
      for(const [i,j] of saved.pairs){
        const a=claims[i],b=claims[j],reason=a.reportId!==b.reportId?conflictReason(b.text,a.text):undefined;
        if(!reason)throw new Error('Saved conflict scan needs to be restarted.');
        pairs.push([i,j]);result.conflicts.push({a,b,reason});
      }
      result.comparisons=saved.comparisons;
      omissions=saved.omissions;
      done=saved.done;
    }finally{active=false;}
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
        if(offset>=total)done=true;
        await opts.save?.(checkpoint());
        if(result.stopped||done||offset>=limit||result.comparisons-comparisonStart>=COMPARISON_LIMIT)break;
        await (opts.yieldControl??delay)();
        checkArchive();
      }
      checkArchive();
      if(offset>=total)done=true;
      await opts.save?.(checkpoint());
      return snapshot();
    }finally{active=false;}
  }
  return {run,snapshot,checkpoint,restore};
}

/** Read-only review of archived reports for one subject. Results are heuristic, never a verdict. */
export async function reviewReportHistory(reader:ArchiveReader,opts:ScanOptions={}):Promise<HistoryReview>{
  return createHistoryReviewSession(reader).run(opts);
}

import React,{useCallback,useEffect,useRef,useState} from 'react';
import {StyleSheet,Text,TouchableOpacity,View} from 'react-native';
import {Button} from '../../components/Button';
import {useTheme} from '../../theme';
import {SPACING} from '../../constants';
import {createHistoryReviewSession,type ArchiveReport,type HistoryReview} from '../../learning/reportHistoryReview';
import {readHistoryCheckpoint,saveHistoryCheckpoint,clearHistoryCheckpoint} from '../../learning/historyCheckpointStorage';
import {learningKnowledgeDb as db} from '../../learning/knowledgeDb';
import { logIgnored } from '../../utils/logIgnored';
import { ErrorState } from '../../components/ErrorState';

const PAGE=20;
type Report=ReturnType<typeof db.reportPage>[number];
export function HistoricalReportsPanel({subjectId,revision,running}:{subjectId:string;revision:number;running:boolean}){
  const {colors}=useTheme();
  const [opened,setOpened]=useState(false);
  const [page,setPage]=useState(0);
  const [rows,setRows]=useState<Report[]>([]);
  const [count,setCount]=useState(0);
  const [expanded,setExpanded]=useState('');
  const [scan,setScan]=useState<HistoryReview|null>(null);
  const [busy,setBusy]=useState(false);
  const [savedCount,setSavedCount]=useState(0);
  const [storageWarning,setStorageWarning]=useState(false);
  const [error,setError]=useState('');
  const [errorSource,setErrorSource]=useState<'load'|'scan'|null>(null);
  const active=useRef<{cancelled:boolean}|null>(null);
  const session=useRef<ReturnType<typeof createHistoryReviewSession>|null>(null);
  useEffect(()=>{
    session.current=null;setScan(null);setBusy(false);setError('');setErrorSource(null);setSavedCount(0);setStorageWarning(false);
    let live=true;
    readHistoryCheckpoint(subjectId).then(saved=>{if(live)setSavedCount(saved&&!saved.done?saved.offset:0);}).catch(logIgnored('history checkpoint read'));
    return ()=>{live=false;if(active.current)active.current.cancelled=true;active.current=null;session.current=null;};
  },[subjectId,revision]);
  const loadRows=useCallback(()=>{
    try{
      setCount(db.reportCount(subjectId));
      setRows(db.reportPage(subjectId,PAGE,page*PAGE));
      setExpanded('');
      setError('');setErrorSource(null);
    }catch(e){setError(String((e as Error)?.message??e));setErrorSource('load');}
  },[subjectId,page]);
  useEffect(()=>{
    if(!opened)return;
    loadRows();
  },[opened,loadRows,revision]);
  const start=async()=>{
    if(active.current||running)return;
    const token={cancelled:false};
    active.current=token;
    setBusy(true);setError('');setErrorSource(null);
    try{
      if(!session.current?.snapshot().more){
        const next=createHistoryReviewSession({count:()=>db.reportCount(subjectId),page:(n,offset)=>db.reportPage(subjectId,n,offset) as ArchiveReport[]});
        const saved=await readHistoryCheckpoint(subjectId);
        if(token.cancelled)return;
        if(saved&&!saved.done){
          await next.restore(saved,{stop:()=>token.cancelled});
        }
        if(token.cancelled)return;
        session.current=next;setScan(next.snapshot());
      }
      const result=await session.current.run({
        stop:()=>token.cancelled,
        progress:r=>{if(active.current===token&&!token.cancelled)setScan(r);},
        save:async checkpoint=>{
          if(active.current!==token)return;
          try{await saveHistoryCheckpoint(subjectId,checkpoint);if(active.current===token)setSavedCount(checkpoint.done?0:checkpoint.offset);}
          catch{if(active.current===token)setStorageWarning(true);}
        },
      });
      if(active.current===token)setScan(result);
    }catch(e){if(active.current===token){session.current=null;setError(String((e as Error)?.message??e));setErrorSource('scan');if(!token.cancelled){await clearHistoryCheckpoint(subjectId).catch(()=>undefined);setSavedCount(0);}}}
    finally{if(active.current===token){active.current=null;setBusy(false);}}
  };
  return <View style={[s.panel,{borderColor:colors.border}]}>
    <Button title={opened?'Hide complete report archive':'Browse complete report archive'} variant="outline" onPress={()=>setOpened(v=>!v)} testID="history-archive-toggle"/>
    {opened&&<>
      <Text style={{color:colors.textSecondary}}>Archived reports retain their original text and judge verdict. A judge pass is not verification.</Text>
      <Text style={{color:colors.text}}>{count?Math.min(page*PAGE+1,count):0}-{Math.min((page+1)*PAGE,count)} of {count} reports</Text>
      <View style={s.row}>
        <Button title="Previous" size="small" variant="outline" disabled={page===0} onPress={()=>setPage(p=>Math.max(0,p-1))}/>
        <Button title="Next" size="small" variant="outline" disabled={(page+1)*PAGE>=count} onPress={()=>setPage(p=>p+1)}/>
      </View>
      {rows.map(r=><TouchableOpacity key={r.id} onPress={()=>setExpanded(id=>id===r.id?'':r.id)} style={[s.report,{borderColor:colors.border}]} accessibilityRole="button" accessibilityLabel={r.q} accessibilityState={{expanded:expanded===r.id}}>
        <Text style={{color:colors.text}}>{r.q}</Text>
        <Text style={{color:colors.textSecondary}}>{new Date(r.at).toLocaleString()} · {r.status}{r.score!==undefined?` · ${r.score}/10`:''}</Text>
        {expanded===r.id&&<>
          <Text selectable style={{color:colors.text}}>{r.text}</Text>
          {!!r.why&&<Text selectable style={{color:colors.textSecondary}}>Judge: {r.why}</Text>}
          {r.sourceList?.map(source=><Text key={source.n} selectable style={{color:colors.textSecondary}}>[{source.n}] {source.title} {source.locator??''}{source.url?` · ${source.url}`:''}</Text>)}
          {!!r.sources&&<Text selectable style={{color:colors.textSecondary}}>{r.sources}</Text>}
        </>}
      </TouchableOpacity>)}
      <Button title={busy?'Pause conflict scan':(scan?.more||savedCount>0)?'Resume conflict scan':'Find potential conflicts in archived reports'} variant="outline" disabled={!busy&&running} onPress={()=>{if(busy){if(active.current)active.current.cancelled=true;}else void start();}} testID="history-conflict-scan"/>
      {!busy&&savedCount>0&&!scan&&<Text style={{color:colors.textSecondary}}>Saved progress: {savedCount} reports. Resume restores previous comparisons.</Text>}
      {storageWarning&&<Text style={{color:colors.error}}>Could not save scan progress on this device. Keep this screen open to resume.</Text>}
      <Text style={{color:colors.textSecondary}}>Compares related claims locally. This does not change reports, lessons or verification status. Stop learning before scanning.</Text>
      {scan&&<>
        <Text style={{color:colors.text}}>{busy?'Scanning':'Reviewed'} {scan.reports} reports, {scan.claims} claims · {scan.conflicts.length} potential conflicts.</Text>
        {scan.limited&&<Text style={{color:colors.textSecondary}}>Some comparisons were limited to protect memory and performance; results are not exhaustive.</Text>}
        {scan.stopped&&<Text style={{color:colors.textSecondary}}>Scan paused. Results cover only the reports processed.</Text>}
        {scan.more&&<Text style={{color:colors.textSecondary}}>More reports remain. Resume continues with previous comparisons, including after reopening Atlantis.</Text>}
        {scan.conflicts.map((c,i)=><View key={`${c.a.reportId}-${c.b.reportId}-${i}`} style={[s.report,{borderColor:colors.border}]}>
          <Text style={{color:colors.error}}>{c.reason}</Text>
          <Text selectable style={{color:colors.text}}>{c.a.question} · {new Date(c.a.at).toLocaleDateString()}{'\n'}{c.a.text}</Text>
          <Text selectable style={{color:colors.text}}>{c.b.question} · {new Date(c.b.at).toLocaleDateString()}{'\n'}{c.b.text}</Text>
        </View>)}
      </>}
      {!!error && <ErrorState message={String(error)} retry={{label:'Try again',disabled:busy||running,onPress:()=>{if(errorSource==='scan'){setError('');setErrorSource(null);void start();}else{loadRows();}}}} />}
    </>}
  </View>;
}
const s=StyleSheet.create({panel:{borderWidth:1,borderRadius:10,padding:SPACING.md,gap:SPACING.sm},row:{flexDirection:'row',gap:SPACING.sm},report:{borderTopWidth:1,paddingVertical:SPACING.sm,gap:SPACING.xs+SPACING.xxs}});

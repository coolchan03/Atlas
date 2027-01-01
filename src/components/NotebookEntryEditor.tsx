import React,{useEffect,useRef,useState} from 'react';
import { ActivityIndicator,Modal,ScrollView,StyleSheet,Text,TextInput,TouchableOpacity,View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from './Button';
import { useTheme } from '../theme';
import { appendNotebookEvidence,appendNotebookNote,NOTEBOOK_SECTIONS,notebookSourcePreview,type NotebookSection,type FindingStatus } from '../services/notebookEntries';
import { notebookSources,readNotebookSource,requireOpenNotebookProject,type NotebookSource } from '../services/notebookSources';
import { useProjectStore } from '../stores/projectStore';
import { isProtectedProjectUnlocked } from '../stores/protectionState';
import { ErrorState } from './ErrorState';
import { FONT_SIZE } from '../constants';

type Props={projectId:string;documentId?:number;text:string;onAdd:(text:string)=>void;onClose:()=>void};
type FieldProps={label:string;value:string;onChange:(v:string)=>void;limit:number;id:string;multiline?:boolean};
function Field({label,value,onChange,limit,id,multiline}:FieldProps) {
 const {colors}=useTheme();
 return <View style={s.field}>
  <Text style={{color:colors.textSecondary}}>{label}</Text>
  <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} maxLength={limit} multiline={multiline} placeholderTextColor={colors.textMuted} style={[s.input,{color:colors.text,borderColor:colors.border}]} testID={id}/>
 </View>;
}
const STATUS:FindingStatus[]=['supported by user review','uncertain','disputed'];
function Choice({label,selected,onPress,id}:{label:string;selected:boolean;onPress:()=>void;id:string}) {
 const {colors}=useTheme();
 return <TouchableOpacity accessibilityRole="radio" accessibilityState={{selected}} onPress={onPress} style={[s.choice,{borderColor:selected?colors.primary:colors.border}]} testID={id} accessibilityLabel={label}><Text style={{color:colors.text}}>{label}</Text></TouchableOpacity>;
}
function NoteForm({text,onAdd,projectId}:{text:string;onAdd:(text:string)=>void;projectId:string}) {
 const [section,setSection]=useState<NotebookSection>('question');
 const [note,setNote]=useState('');
 const [error,setError]=useState('');
 const add=()=>{try{requireOpenNotebookProject(projectId);onAdd(appendNotebookNote(text,section,note));}catch(e){setError(String((e as Error).message));}};
 return <View style={s.field}>
  <View style={s.row}>{(Object.keys(NOTEBOOK_SECTIONS) as NotebookSection[]).map(k=><Choice key={k} id={`notebook-section-${k}`} label={NOTEBOOK_SECTIONS[k]} selected={section===k} onPress={()=>setSection(k)}/>)}</View>
  <Field label="Note" value={note} onChange={setNote} limit={4000} id="notebook-note" multiline/>
  {!!error && <ErrorState message={String(error)} />}
  <Button title="Add note" disabled={!note.trim()} onPress={add} testID="notebook-add-note"/>
 </View>;
}
function SourcePicker({projectId,excludeId,onSource}:{projectId:string;excludeId?:number;onSource:(v:{source:NotebookSource;text:string})=>void}) {
 const {colors}=useTheme();
 const [docs,setDocs]=useState<NotebookSource[]>([]);
 const [search,setSearch]=useState('');
 const [busy,setBusy]=useState(true);
 const [error,setError]=useState('');
 const live=useRef(true);
 useEffect(()=>{
  live.current=true;
  notebookSources(projectId,excludeId).then(v=>{if(live.current)setDocs(v);}).catch(e=>{if(live.current)setError(String(e.message||e));}).finally(()=>{if(live.current)setBusy(false);});
  return ()=>{live.current=false;};
 },[projectId,excludeId]);
 const choose=async(id:number)=>{
  setBusy(true);setError('');
  try{const v=await readNotebookSource(projectId,id);if(live.current)onSource(v);}
  catch(e){if(live.current)setError(String((e as Error).message));}finally{if(live.current)setBusy(false);}
 };
 const found=docs.filter(d=>d.name.toLowerCase().includes(search.toLowerCase()));
 return <View style={s.field}>
  <Field label="Filter documents in this project" value={search} onChange={setSearch} limit={120} id="notebook-source-filter"/>
  {busy&&<ActivityIndicator color={colors.primary}/>}
  {!!error && <ErrorState message={String(error)} />}
  {!busy&&!found.length&&<Text style={{color:colors.textMuted}}>No matching documents. Add a readable source to the project first.</Text>}
  {found.slice(0,40).map(d=><Button key={d.id} title={d.name} variant="outline" disabled={busy} onPress={()=>{void choose(d.id);}} testID={`notebook-source-${d.id}`}/>)}
  {found.length>40&&<Text style={{color:colors.textSecondary}}>Showing 40 documents. Refine the filter to locate more.</Text>}
 </View>;
}
function EvidenceForm({projectId,text,onAdd,selected,change}:{projectId:string;text:string;onAdd:(text:string)=>void;selected:{source:NotebookSource;text:string};change:()=>void}) {
 const {colors}=useTheme();
 const [query,setQuery]=useState('');
 const [finding,setFinding]=useState('');
 const [quote,setQuote]=useState('');
 const [locator,setLocator]=useState('');
 const [status,setStatus]=useState<FindingStatus>('uncertain');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const live=useRef(true);
 useEffect(()=>()=>{live.current=false;},[]);
 const preview=notebookSourcePreview(selected.text,query);
 const add=async()=>{
  setBusy(true);setError('');
  try{
   const latest=await readNotebookSource(projectId,selected.source.id);
   const next=appendNotebookEvidence(text,{docId:latest.source.id,name:latest.source.name,locator,quote,finding,status},latest.text);
   if(live.current)onAdd(next);
  }catch(e){if(live.current)setError(String((e as Error).message));}finally{if(live.current)setBusy(false);}
 };
 return <View style={s.field}>
  <Text style={[s.heading,{color:colors.text}]}>{selected.source.name}</Text>
  <Button title="Choose another source" size="small" variant="outline" onPress={change} disabled={busy}/>
  <Field label="Find text in this source" value={query} onChange={setQuery} limit={200} id="notebook-source-search"/>
  <Text selectable style={[s.preview,{color:colors.textSecondary,borderColor:colors.border}]}>{preview.found?preview.text:'No matching text'}</Text>
  <Text style={{color:colors.textMuted}}>Showing extracted text near character {preview.offset+1}. Search for any passage; select and copy the exact quote. Check page numbers against the original.</Text>
  <Field label="Finding or conclusion" value={finding} onChange={setFinding} limit={2000} id="notebook-finding" multiline/>
  <Field label="Page, section or locator" value={locator} onChange={setLocator} limit={120} id="notebook-locator"/>
  <Field label="Verbatim supporting or contradictory passage" value={quote} onChange={setQuote} limit={1500} id="notebook-quote" multiline/>
  <View style={s.row}>{STATUS.map(v=><Choice key={v} label={v} selected={v===status} onPress={()=>setStatus(v)} id={`notebook-status-${v}`}/>)}</View>
  {!!error && <ErrorState message={String(error)} testID="notebook-evidence-error" />}
  <Button title="Add evidence entry" onPress={()=>{void add();}} disabled={busy||!finding.trim()||!locator.trim()||!quote.trim()} loading={busy} testID="notebook-add-evidence"/>
 </View>;
}
export function NotebookEntryEditor(p:Props) {
 const {colors}=useTheme();
 const [kind,setKind]=useState<'note'|'evidence'>('evidence');
 const [selected,setSelected]=useState<{source:NotebookSource;text:string}|null>(null);
 const project=useProjectStore(st=>st.projects.find(x=>x.id===p.projectId));
 const locked=!project||!!(project.pinVerifier||project.protectedBlob)&&!isProtectedProjectUnlocked(p.projectId);
 const {onClose}=p;
 useEffect(()=>{if(locked){setSelected(null);onClose();}},[locked,onClose]);
 if(locked)return null;
 return <Modal visible onRequestClose={p.onClose} animationType="slide">
  <SafeAreaView style={[s.shell,{backgroundColor:colors.background}]}>
   <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
    <View style={s.row}>
     <Text style={[s.heading,s.flex,{color:colors.text}]}>Research notebook entry</Text>
     <Button title="Close" variant="ghost" size="small" onPress={p.onClose}/>
    </View>
    <Text style={{color:colors.textSecondary}}>Adds a structured entry to this document. Review and Save the shared notebook afterward. No copy is made outside its project.</Text>
    <View style={s.row}>
     <Choice label="Source evidence" selected={kind==='evidence'} onPress={()=>setKind('evidence')} id="notebook-entry-evidence"/>
     <Choice label="Note or action" selected={kind==='note'} onPress={()=>{setSelected(null);setKind('note');}} id="notebook-entry-note"/>
    </View>
    {kind==='note'?<NoteForm text={p.text} projectId={p.projectId} onAdd={p.onAdd}/>:selected?<EvidenceForm key={selected.source.id} projectId={p.projectId} text={p.text} selected={selected} onAdd={p.onAdd} change={()=>setSelected(null)}/>:<SourcePicker projectId={p.projectId} excludeId={p.documentId} onSource={setSelected}/>}
   </ScrollView>
  </SafeAreaView>
 </Modal>;
}
const s=StyleSheet.create({shell:{flex:1},content:{padding:16,gap:12,paddingBottom:40},field:{gap:8},row:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:8},flex:{flex:1},heading:{fontSize: FONT_SIZE.subtitle,fontWeight:'400'},choice:{borderWidth:1,borderRadius:8,padding:8},input:{borderWidth:1,borderRadius:8,padding:9},preview:{borderWidth:1,borderRadius:8,padding:9,lineHeight:19}});

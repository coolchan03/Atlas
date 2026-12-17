import React, {useState} from 'react';
import {Alert, Share, FlatList, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useNavigation, useRoute, type RouteProp} from '@react-navigation/native';
import {useTheme} from '../theme';
import {Button} from '../components/Button';
import {DocumentReadView} from '../components/DocumentReadView';
import {useArtifacts} from '../artifacts/store';
import {exportArtifact} from '../artifacts/export';
import type {DocumentStyle} from '../services/docxExport';
import {chooseDocumentLook} from '../services/documentLook';
import {RevisionComparison} from '../artifacts/RevisionComparison';
import {ArtifactSourceLink} from '../artifacts/ArtifactSourceLink';
import {isPublicPinSource,livePinScope} from '../pins/privacy';
import {ARTIFACT_FORMATS, type Artifact, type ArtifactFormat} from '../artifacts/model';
import {CodeBlockView} from '../components/codeView/CodeBlockView';
import {parseCodeInfo} from '../components/codeView/codeInfo';
import type {RootStackParamList} from '../navigation/types';
import { whatToTry } from '../utils/whatToTry';

const FORMATS = ARTIFACT_FORMATS;

/** The fence info the code viewer reads for a saved code artifact: its language, and its title when that is a file name. */
function codeInfoFor(title:string,language?:string):string {
  const name=title.trim();
  const file=/^[\w./\\-]+\.[A-Za-z0-9]{1,6}$/.test(name);
  return `${language ?? (file ? parseCodeInfo(name).language : 'text')}${file?` title=${name}`:''}`;
}
/** The read view: code in the code viewer (no save, it already is an artifact); anything else as a document. */
function ArtifactPreview({format,text,title,language}:{format:ArtifactFormat;text:string;title:string;language?:string}) {
  if(format!=='code')return <DocumentReadView text={text} initialFormatted={format==='markdown'}/>;
  return <ScrollView style={s.flex} testID="artifact-code-preview"><CodeBlockView code={text} info={codeInfoFor(title,language)} saveable={false}/></ScrollView>;
}
function editorDefaults(artifact?: Artifact) {
  const latest = artifact?.revisions.at(-1);
  return { title: artifact?.title ?? '', text: latest?.text ?? '', id: latest?.id ?? '', format: artifact?.format ?? 'markdown' as ArtifactFormat };
}
function ArtifactExportBar({format,busy,dirty,runExport}:{format:ArtifactFormat;busy:boolean;dirty:boolean;runExport:(word:boolean)=>Promise<void>}) {
  const {colors}=useTheme();
  return <>
    <View style={s.bar}>
      <Button title="Export original format" size="small" onPress={()=>{void runExport(false);}} disabled={busy||dirty}/>
      {(format==='markdown'||format==='text')&&<Button title="Export Word" size="small" onPress={()=>{void runExport(true);}} disabled={busy||dirty}/>}
    </View>
    {dirty&&<Text style={[s.note,{color:colors.textMuted}]}>Save changes as a new version before exporting.</Text>}
  </>;
}
function shareArtifact(artifact:Artifact,version:string) {
  Alert.alert('Share a copy?','The selected revision will leave Atlantis through the system share sheet. Only share with people and apps you trust.',[{text:'Cancel',style:'cancel'},{text:'Share',onPress:()=>{
    const latest=useArtifacts.getState().artifacts.find(a=>a.id===artifact.id);
    const revision=latest?.revisions.find(r=>r.id===version);
    if(!latest||!revision||(latest.source&&!isPublicPinSource(latest.source.conversationId,livePinScope()))){Alert.alert('Cannot share','This revision or its original source is unavailable or protected.');return;}
    Share.share({title:latest.title,message:revision.text}).catch(e=>Alert.alert('Share failed',whatToTry(e)));
  }}]);
}
function ArtifactHistoryActions({artifact,version,expected,busy,dirty,restore}:{artifact:Artifact;version:string;expected:string;busy:boolean;dirty:boolean;restore:()=>void}) {
  const [comparing,setComparing]=useState(false);
  const historical=version!==expected;
  return <>
    <View style={s.bar}>
      <Button title="Share text" size="small" variant="outline" disabled={busy||dirty} onPress={()=>shareArtifact(artifact,version)} testID="artifact-share"/>
      {historical&&<><Button title="Compare with latest" size="small" disabled={busy||dirty} onPress={()=>setComparing(true)} testID="artifact-compare"/>
        <Button title="Restore as new version" size="small" disabled={busy||dirty} onPress={()=>Alert.alert('Restore this version?','The latest version will remain in history.',[{text:'Cancel',style:'cancel'},{text:'Restore',onPress:restore}])} testID="artifact-restore"/></>}
    </View>
    {comparing&&<RevisionComparison older={artifact.revisions.find(r=>r.id===version)?.text??''} latest={artifact.revisions.at(-1)?.text??''} onClose={()=>setComparing(false)}/>}
  </>;
}
function ArtifactEditor({artifact,close,draft}:{artifact?:Artifact;close:()=>void;draft?:{title:string;text:string}}) {
  const {colors}=useTheme();
  const initial=draft&&!artifact?{title:draft.title,text:draft.text,format:'text' as const,id:''}:editorDefaults(artifact);
  const [title,setTitle]=useState(initial.title);
  const [text,setText]=useState(initial.text);
  const [format,setFormat]=useState<ArtifactFormat>(initial.format);
  const [preview,setPreview]=useState(false);
  const [busy,setBusy]=useState(false);
  const [version,setVersion]=useState(initial.id);
  const [expected,setExpected]=useState(initial.id);
  const [savedTitle,setSavedTitle]=useState(artifact?initial.title:'');
  const [savedText,setSavedText]=useState(artifact?initial.text:'');
  const dirty=title!==savedTitle || text!==savedText;
  const back=()=>{
    if(busy) return;
    if(!dirty) close(); else Alert.alert('Discard edits?','Your unsaved changes will be lost.',[{text:'Keep editing',style:'cancel'},{text:'Discard',style:'destructive',onPress:close}]);
  };
  const save=()=>{
    if(busy) return;
    try{
      if(artifact){
        useArtifacts.getState().save(artifact.id,expected,{title,text});
        const updated=useArtifacts.getState().artifacts.find(a=>a.id===artifact.id)!;
        const current=updated.revisions[updated.revisions.length-1];
        setExpected(current.id);setVersion(current.id);setTitle(updated.title);setSavedTitle(updated.title);setSavedText(current.text);
      }else{
        useArtifacts.getState().create({title,text,format});
        close();
      }
    }catch(e){Alert.alert('Could not save artifact',(e as Error).message);}
  };
  const showVersion=(id:string)=>{
    const revision=artifact?.revisions.find(r=>r.id===id);
    if(!revision) return;
    const load=()=>{setVersion(id);setText(revision.text);setSavedText(revision.text);setTitle(artifact!.title);setSavedTitle(artifact!.title);setPreview(true);};
    if(dirty) Alert.alert('Replace unsaved edits?','The selected version will load into your editor. Save to make a new revision.',[{text:'Cancel',style:'cancel'},{text:'Load',onPress:load}]); else load();
  };
  const exportWith=async(word:boolean,look:DocumentStyle='plain')=>{
    if(!artifact || busy || dirty) return;
    setBusy(true);
    try{ const path=await exportArtifact(artifact,version,{word,look}); Alert.alert('Export saved',`${path}\n\nThis is a separate copy. Remove it manually if you later protect the source chat.`); }
    catch(e){Alert.alert('Export failed',(e as Error).message);}
    finally{setBusy(false);}
  };
  /** Word exports ask which look to use first: plain, professional or pretty. */
  const runExport=async(word:boolean)=>{
    if(!word) return exportWith(false);
    const look=await chooseDocumentLook();
    if(look) await exportWith(true,look);
  };
  return <KeyboardAvoidingView style={s.flex} behavior={Platform.OS==='ios'?'padding':undefined}>
    <View style={s.bar}><TouchableOpacity onPress={back} accessibilityRole="button"><Text style={{color:colors.primary}}>Back</Text></TouchableOpacity>
      <Text style={[s.heading,s.flex,{color:colors.text}]}>{artifact?'Edit artifact':'New artifact'}</Text>
      <Button title="Save" size="small" onPress={save} disabled={busy||!title.trim()||!text.trim()||!dirty} testID="artifact-save"/>
    </View>
    <TextInput value={title} onChangeText={setTitle} maxLength={100} placeholder="Title" placeholderTextColor={colors.textMuted} style={[s.input,{color:colors.text,borderColor:colors.border}]} testID="artifact-title"/>
    {!!artifact&&<ArtifactSourceLink source={artifact.source}/>}
    {!artifact&&<View style={s.bar}>{FORMATS.map(f=><TouchableOpacity key={f} onPress={()=>setFormat(f)} accessibilityRole="radio" accessibilityState={{selected:format===f}}><Text style={{color:format===f?colors.primary:colors.textMuted}}>{f}</Text></TouchableOpacity>)}</View>}
    <View style={s.bar}><Button title={preview?'Edit':'Preview'} size="small" variant="ghost" onPress={()=>setPreview(v=>!v)}/>
      {!!artifact&&<Text style={[s.flex,{color:colors.textMuted}]}>{artifact.revisions.length} saved versions</Text>}
    </View>
    {!!artifact&&<ScrollView horizontal style={s.versions} keyboardShouldPersistTaps="handled">{artifact.revisions.map((r,i)=><TouchableOpacity key={r.id} style={s.version} onPress={()=>showVersion(r.id)} accessibilityRole="button" testID={`artifact-version-${i+1}`}><Text style={{color:version===r.id?colors.primary:colors.textMuted}}>v{i+1}</Text></TouchableOpacity>)}</ScrollView>}
    {preview?<ArtifactPreview key={version || 'draft'} format={format} text={text} title={title} language={artifact?.language}/>:<TextInput value={text} onChangeText={setText} multiline maxLength={160000} placeholder="Write or paste your content" placeholderTextColor={colors.textMuted} style={[s.editor,{color:colors.text,borderColor:colors.border}]} testID="artifact-text"/>}
    {!!artifact&&<ArtifactExportBar format={format} busy={busy} dirty={dirty} runExport={runExport}/>}
    {!!artifact&&<ArtifactHistoryActions artifact={artifact} version={version} expected={expected} busy={busy} dirty={dirty} restore={save}/>}

  </KeyboardAvoidingView>;
}

export function ArtifactsScreen(){
  const {colors}=useTheme();
  const navigation=useNavigation<any>();
  const route=useRoute<RouteProp<RootStackParamList,'Artifacts'>>();
  const artifacts=useArtifacts(s=>s.artifacts);
  const [selected,setSelected]=useState<string|null>(route.params?.artifactId ?? null);
  const [creating,setCreating]=useState(!!route.params?.draft);
  const [draft,setDraft]=useState(route.params?.draft);
  const [query,setQuery]=useState('');
  const item=artifacts.find(a=>a.id===selected);
  const remove=(a:Artifact)=>Alert.alert('Delete artifact?',`Delete "${a.title}" and all saved versions? Exported files will remain.`,[{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>useArtifacts.getState().remove(a.id)}]);
  return <SafeAreaView style={[s.flex,s.page,{backgroundColor:colors.background}]} edges={['top','bottom']}>
    {item||creating?<ArtifactEditor key={item?.id ?? 'new'} artifact={item} draft={draft} close={()=>{setSelected(null);setCreating(false);setDraft(undefined);}}/>:<>
      <View style={s.bar}><TouchableOpacity onPress={()=>navigation.goBack()} accessibilityRole="button"><Text style={{color:colors.primary}}>Back</Text></TouchableOpacity><Text style={[s.heading,s.flex,{color:colors.text}]}>Artifacts</Text><Button title="New" size="small" onPress={()=>setCreating(true)} testID="artifact-new"/></View>
      <Text style={[s.note,{color:colors.textMuted}]}>A local library of explicitly saved drafts and replies. Not a PIN vault or part of backup/sync. Export important drafts explicitly to your Atlantis workspace.</Text>
      <TextInput value={query} onChangeText={setQuery} placeholder="Search artifacts" placeholderTextColor={colors.textMuted} style={[s.input,{color:colors.text,borderColor:colors.border}]}/>
      <FlatList data={artifacts.filter(a=>(!route.params?.projectId||a.source?.projectId===route.params.projectId)&&a.title.toLowerCase().includes(query.trim().toLowerCase()))} keyExtractor={a=>a.id} keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<Text style={[s.note,{color:colors.textMuted}]}>No matching artifacts. Create a draft or save a completed ordinary chat reply.</Text>}
        renderItem={({item:a})=><View style={[s.bar,s.item,{borderColor:colors.border}]}><TouchableOpacity style={s.flex} onPress={()=>setSelected(a.id)} accessibilityRole="button"><Text style={[s.heading,{color:colors.text}]}>{a.title}</Text><Text style={[s.note,{color:colors.textMuted}]}>{a.format==='code'&&a.language?a.language:a.format} · {a.revisions.length} versions</Text></TouchableOpacity><TouchableOpacity onPress={()=>remove(a)} accessibilityRole="button" accessibilityLabel={`Delete ${a.title}`}><Text style={{color:colors.error}}>Delete</Text></TouchableOpacity></View>}/>
    </>}
  </SafeAreaView>;
}

const s=StyleSheet.create({
  flex:{flex:1,minHeight:0},page:{padding:14},bar:{flexDirection:'row',alignItems:'center',gap:10,paddingVertical:8,flexWrap:'wrap'},
  heading:{fontWeight: '400',fontSize:16},note:{fontSize:12,lineHeight:18},input:{borderWidth:1,borderRadius:8,padding:10,marginVertical:8},
  editor:{flex:1,minHeight:90,borderWidth:1,borderRadius:8,padding:12,textAlignVertical:'top'},
  item:{borderBottomWidth:1},versions:{flexGrow:0},version:{padding:10},
});

import React,{useEffect,useRef,useState} from 'react';
import {Alert,Modal,ScrollView,StyleSheet,Text,TouchableOpacity,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {Button} from '../components/Button';
import {useTheme} from '../theme';
import {listWorkspaceFiles,organizeWorkspaceFiles} from './organizeFiles';
import {organizePlan,type WorkspaceFile} from './organizationPlan';
import { FONT_SIZE } from '../constants';

export function WorkspaceOrganizer({onClose}:{onClose:()=>void}) {
  const {colors}=useTheme();
  const [root,setRoot]=useState('');
  const [files,setFiles]=useState<WorkspaceFile[]>([]);
  const [selected,setSelected]=useState<string[]>([]);
  const [busy,setBusy]=useState(true);
  const [review,setReview]=useState(false);
  const [result,setResult]=useState('');
  const [error,setError]=useState('');
  const live=useRef(true);
  const running=useRef(false);
  useEffect(()=>{
    live.current=true;
    listWorkspaceFiles().then(v=>{if(live.current){setRoot(v.root);setFiles(v.files);}}).catch(e=>{if(live.current)setError(String(e.message||e));}).finally(()=>{if(live.current)setBusy(false);});
    return ()=>{live.current=false;};
  },[]);
  const chosen=files.filter(f=>selected.includes(f.name));
  const start=()=>{
    if(running.current) return;
    running.current=true;setBusy(true);
    organizeWorkspaceFiles(root,chosen).then(v=>{
      if(live.current)setResult([`Copies saved in ${v.folder}`,...v.results.map(r=>`${r.ok?'Copied':'Failed'}: ${r.name} - ${r.detail}`)].join('\n'));
    }).catch(e=>{if(live.current)setError(String(e.message||e));}).finally(()=>{running.current=false;if(live.current)setBusy(false);});
  };
  const check=()=>{try{organizePlan(chosen);setError('');setReview(true);}catch(e){setError((e as Error).message);}};
  const close=()=>{if(!running.current)onClose();};
  return <Modal visible onRequestClose={close} animationType="slide">
    <SafeAreaView style={[s.fill,{backgroundColor:colors.background}]} edges={['top','bottom']}>
      <View style={s.bar}><Text style={[s.heading,{color:colors.text}]}>Organize workspace</Text><Button title="Close" size="small" disabled={busy} onPress={close}/></View>
      <ScrollView contentContainerStyle={s.body}>
        <Text style={{color:colors.textSecondary}}>Select files in Atlantis's workspace. A new folder will contain verified copies grouped by file type. Originals and existing folders are not changed.</Text>
        {!!error&&<Text style={{color:colors.error}}>{error}</Text>}
        {busy&&<Text style={{color:colors.text}}>Working…</Text>}
        {result?<Text selectable style={{color:colors.text}}>{result}</Text>:review?<>
          {organizePlan(chosen).map(f=><Text key={f.name} style={{color:colors.text}}>{f.name} - {f.category}</Text>)}
          <Button title="Copy selected files" disabled={busy} testID="organize-confirm" onPress={()=>Alert.alert('Create organized copies?',`Copy ${chosen.length} files into a new folder? Originals are kept.`,[{text:'Cancel',style:'cancel'},{text:'Copy',onPress:start}])}/>
          <Button title="Change selection" disabled={busy} variant="outline" onPress={()=>setReview(false)}/>
        </>:<>
          {!busy&&!files.length&&!error&&<Text style={{color:colors.textMuted}}>No files at the top level of this workspace.</Text>}
          {files.map(f=><TouchableOpacity key={f.name} accessibilityRole="checkbox" accessibilityState={{checked:selected.includes(f.name)}} disabled={busy} style={[s.file,{borderColor:colors.border}]} onPress={()=>setSelected(old=>old.includes(f.name)?old.filter(n=>n!==f.name):[...old,f.name])}>
            <Text style={{color:colors.text}}>{selected.includes(f.name)?'Selected: ':''}{f.name}</Text><Text style={{color:colors.textMuted}}>{Math.ceil(f.size/1024)} KB</Text>
          </TouchableOpacity>)}
          <Button title={`Review ${selected.length} selected`} disabled={busy||!selected.length} onPress={check} testID="organize-review"/>
        </>}
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}
const s=StyleSheet.create({fill:{flex:1},bar:{padding:14,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},heading:{fontSize: FONT_SIZE.title,fontWeight:'400'},body:{padding:16,gap:12},file:{borderWidth:1,borderRadius:8,padding:10,gap:4}});

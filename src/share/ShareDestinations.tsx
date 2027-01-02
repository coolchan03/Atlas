import React,{useEffect,useRef,useState} from 'react';
import {Alert,StyleSheet,Text,TouchableOpacity,View} from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import {useNavigation} from '@react-navigation/native';
import {useTheme} from '../theme';
import type {SharedFile} from '../navigation/types';
import {documentService} from '../services/documentService';
import {ragService} from '../services/rag';
import {useProjectStore} from '../stores/projectStore';
import {MAX_REVISION_CHARS} from '../artifacts/model';
import {checkedSharedText,MAX_SHARED_TOPIC,MAX_SHARED_WORKFLOW} from './boundedText';
import {sharedKind,sharedName} from './sharedFile';
import { FONT_SIZE } from '../constants';

export function ShareDestinations({text,file}:{text:string;file?:SharedFile}) {
  const {colors}=useTheme();
  const nav=useNavigation<any>();
  const [busy,setBusy]=useState(false);
  const running=useRef(false);
  const projects=useProjectStore(st=>st.projects);
  const [picking,setPicking]=useState(false);
  const alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  const picture=file&&sharedKind(file.mime)==='picture';
  const caption=text.trim();
  const withCaption=(body:string)=>{const kept=body.trim();return kept&&caption&&kept!==caption?`${kept}\n\n${caption}`:kept||caption;};
  const read=async(max:number)=>checkedSharedText(file?withCaption(await documentService.textFromPicked(file.uri,sharedName(file.mime),max+1)):withCaption(text),max);
  const prepare=(task:()=>Promise<void>)=>{
    if(running.current)return;
    running.current=true;setBusy(true);
    void task().catch(e=>{if(alive.current)Alert.alert('Could not import',String((e as Error).message));}).finally(()=>{running.current=false;if(alive.current)setBusy(false);});
  };
  const helper=(job:string)=>{
    try{
      // A shared file is opened only after the user presses Import inside the helper.
      nav.replace('Workflows',file?{job,sharedFile:file,...(caption?{sharedText:checkedSharedText(caption,MAX_SHARED_WORKFLOW)}:{})}:{job,sharedText:checkedSharedText(text,MAX_SHARED_WORKFLOW)});
    }catch(e){Alert.alert('Could not import',(e as Error).message);}
  };
  const chat=(ask:string,tool:string)=>prepare(async()=>{
    const value=await read(MAX_SHARED_TOPIC);
    if(alive.current)nav.replace('Chat',{starter:`${ask}\n\n${value}`,scopedTools:[tool]});
  });
  const saveTo=(project:{id:string;name:string})=>prepare(async()=>{
    const value=await read(MAX_SHARED_TOPIC);
    await ragService.saveProjectNote({projectId:project.id,name:'Saved notes.md',text:value,mode:'append'});
    if(alive.current){setPicking(false);Alert.alert('Saved',`Added to Saved notes.md in ${project.name}.`);}
  });
  if(!file&&!text.trim())return null;
  return <View style={s.list}>
    <Text style={{color:colors.textSecondary}}>Work with the shared source</Text>
    <Destination label="Extract fields to a table" icon="grid" id="share-extract" disabled={busy} press={()=>helper('structured-extraction')}/>
    {!picture&&<>
      <Destination label="Ask a team" icon="users" id="share-team" disabled={busy} press={()=>prepare(async()=>{
        const value=await read(MAX_SHARED_TOPIC);
        if(alive.current)nav.replace('Teams',{shared:value});
      })}/>
      <Destination label="Write an email or message about it" icon="mail" id="share-email" disabled={busy} press={()=>chat('Help me write an email about this. Show me the draft; nothing is sent.','draft_message')}/>
      <Destination label="Make slides or a document from it" icon="monitor" id="share-slides" disabled={busy} press={()=>chat('Make a slide deck from this.','manage_document')}/>
      <Destination label="Make reminders and calendar entries from it" icon="calendar" id="share-remind" disabled={busy} press={()=>chat('List the dates and tasks in this, then offer to set a reminder for each. Ask me before adding anything.','schedule_task')}/>
      <Destination label="Study it with flashcards and questions" icon="book-open" id="share-study" disabled={busy} press={()=>chat('Make flashcards and practice questions from this.','study_helpers')}/>
      <Destination label="Check the numbers in it" icon="bar-chart-2" id="share-analyse" disabled={busy} press={()=>chat('Analyse the figures in this and say what they show and what they do not.','analysis')}/>
      {projects.length>0&&<Destination label="Save to a project" icon="folder-plus" id="share-project" disabled={busy} press={()=>setPicking(!picking)}/>}
      {picking&&projects.map(p=><Destination key={p.id} label={p.name} icon="folder" id={`share-project-${p.id}`} disabled={busy} press={()=>saveTo(p)}/>)}
      <Destination label="Review a letter or notice" icon="file-text" id="share-explain-helper" disabled={busy} press={()=>helper('explain')}/>
      <Destination label="Open as an artifact draft" icon="edit" id="share-artifact" disabled={busy} press={()=>prepare(async()=>{
        const value=await read(MAX_REVISION_CHARS);
        if(alive.current)nav.replace('Artifacts',{draft:{title:'Shared text',text:value}});
      })}/>
      <Destination label="Discuss with local models" icon="users" id="share-collaborate" disabled={busy} press={()=>prepare(async()=>{
        const topic=await read(MAX_SHARED_TOPIC);
        if(alive.current)nav.replace('Roundtable',{topic});
      })}/>
    </>}
    {busy&&<Text style={{color:colors.textMuted}}>Reading the source...</Text>}
  </View>;
}
function Destination({label,icon,id,disabled,press}:{label:string;icon:string;id:string;disabled:boolean;press:()=>void}) {
  const {colors}=useTheme();
  return <TouchableOpacity accessibilityRole="button" disabled={disabled} onPress={press} testID={id} style={[s.row,{borderColor:colors.border}]}>
    <Icon name={icon} size={18} color={colors.primary}/><Text style={[s.label,{color:colors.text}]}>{label}</Text>
  </TouchableOpacity>;
}
const s=StyleSheet.create({list:{gap:10},row:{borderWidth:1,borderRadius:10,padding:14,flexDirection:'row',alignItems:'center',gap:12},label:{fontSize: FONT_SIZE.bodyLarge,flex:1}});

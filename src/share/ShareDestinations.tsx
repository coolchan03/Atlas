import React,{useEffect,useRef,useState} from 'react';
import {Alert,StyleSheet,Text,TouchableOpacity,View} from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import {useNavigation} from '@react-navigation/native';
import {useTheme} from '../theme';
import type {SharedFile} from '../navigation/types';
import {documentService} from '../services/documentService';
import {MAX_REVISION_CHARS} from '../artifacts/model';
import {checkedSharedText,MAX_SHARED_TOPIC,MAX_SHARED_WORKFLOW} from './boundedText';
import {sharedKind,sharedName} from './sharedFile';
import { FONT_SIZE } from '../constants';

export function ShareDestinations({text,file}:{text:string;file?:SharedFile}) {
  const {colors}=useTheme();
  const nav=useNavigation<any>();
  const [busy,setBusy]=useState(false);
  const running=useRef(false);
  const alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  const picture=file&&sharedKind(file.mime)==='picture';
  const read=async(max:number)=>checkedSharedText(file?await documentService.textFromPicked(file.uri,sharedName(file.mime),max+1):text,max);
  const prepare=(task:()=>Promise<void>)=>{
    if(running.current)return;
    running.current=true;setBusy(true);
    void task().catch(e=>{if(alive.current)Alert.alert('Could not import',String((e as Error).message));}).finally(()=>{running.current=false;if(alive.current)setBusy(false);});
  };
  const helper=(job:string)=>{
    try{
      // A shared file is opened only after the user presses Import inside the helper.
      nav.replace('Workflows',file?{job,sharedFile:file}:{job,sharedText:checkedSharedText(text,MAX_SHARED_WORKFLOW)});
    }catch(e){Alert.alert('Could not import',(e as Error).message);}
  };
  if(!file&&!text.trim())return null;
  return <View style={s.list}>
    <Text style={{color:colors.textSecondary}}>Work with the shared source</Text>
    <Destination label="Extract fields to a table" icon="grid" id="share-extract" disabled={busy} press={()=>helper('structured-extraction')}/>
    {!picture&&<>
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

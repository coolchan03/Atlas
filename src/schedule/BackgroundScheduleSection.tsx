import React,{useEffect,useState} from 'react';
import {Alert,StyleSheet,Switch,Text,View} from 'react-native';
import {useTheme} from '../theme';
import {backgroundSchedulerAvailable,backgroundWorkEnabled,configureBackgroundWork} from './headless';
import {useAuthStore} from '../stores/authStore';
import { FONT_SIZE } from '../constants';

export function BackgroundScheduleSection(){
  const {colors}=useTheme();
  const protectedApp=useAuthStore(s=>s.isEnabled);
  const [on,setOn]=useState(false);
  const [busy,setBusy]=useState(true);
  useEffect(()=>{let live=true;void backgroundWorkEnabled('tasks').then(v=>{if(live)setOn(v);}).catch(()=>undefined).finally(()=>{if(live)setBusy(false);});return()=>{live=false;};},[]);
  if(!backgroundSchedulerAvailable())return null;
  const change=async(next:boolean)=>{
    setBusy(true);
    try{await configureBackgroundWork('tasks',next);setOn(next);}catch(e){Alert.alert('Background scheduling',String((e as Error).message||e));}finally{setBusy(false);}
  };
  return <View style={styles.section}>
    <View style={styles.row}>
      <Text style={[styles.label,{color:colors.text}]}>Run AI tasks with Atlantis closed</Text>
      <Switch accessibilityLabel="Run AI tasks with Atlantis closed" value={on} disabled={busy} onValueChange={v=>{ change(v); }} />
    </View>
    <Text style={[styles.note,{color:colors.textSecondary}]}>Android background work can be delayed. Tasks run locally, one at a time, when battery and storage permit. Long tasks may need Atlantis open. PIN-protected apps and remote-only models wait until you return.</Text>
    {protectedApp&&on&&<Text style={[styles.note,{color:colors.textMuted}]}>Your Atlantis PIN is enabled. Closed-app AI work is paused.</Text>}
  </View>;
}

const styles=StyleSheet.create({section:{gap:6,paddingVertical:10},row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},label:{flex:1},note:{fontSize: FONT_SIZE.small}});

import React, {useEffect, useState} from 'react';
import {Alert, NativeModules, PermissionsAndroid, Platform, StyleSheet, Switch, Text, TextInput, View} from 'react-native';
import {useTheme} from '../theme';
import {Button} from '../components/Button';
import {askForNotifications} from './alarms';
import {parseSmsSchedule, validSmsNumber} from './smsPolicy';
import { FONT_SIZE } from '../constants';

type Job={id:string;to:string;at:number;status:string;body?:string;watchUntil?:number;repliedAt?:number};
type Bridge={list():Promise<string>;schedule(to:string,body:string,at:number,watch:boolean):Promise<string>;watch(to:string):Promise<string>;remove(id:string):Promise<boolean>};
const bridge=():Bridge|undefined=>Platform.OS==='android'?NativeModules.AtlasScheduledSms:undefined;
async function permission(send:boolean,watch:boolean) {
  if(send && await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.SEND_SMS)!==PermissionsAndroid.RESULTS.GRANTED)throw new Error('Allow SMS sending to schedule a text.');
  if(watch && await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECEIVE_SMS)!==PermissionsAndroid.RESULTS.GRANTED)throw new Error('Allow incoming SMS access to watch for a reply.');
  if(!(await askForNotifications()) && watch)throw new Error('Allow notifications to receive reply alerts.');
}
export function ScheduledSmsSection() {
  const {colors}=useTheme();
  const [jobs,setJobs]=useState<Job[]>([]);
  const [number,setNumber]=useState('');
  const [body,setBody]=useState('');
  const [time,setTime]=useState('');
  const [watch,setWatch]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const native=bridge();
  const refresh=async()=>{const raw=await bridge()?.list().catch(()=>undefined);if(!raw)return;let rows:unknown;try{rows=JSON.parse(raw);}catch{return;}if(Array.isArray(rows))setJobs(rows);};
  useEffect(()=>{
    if(!native)return;
    let alive=true;
    const poll=()=>{void native.list().then(raw=>{if(alive){const rows=JSON.parse(raw);if(Array.isArray(rows))setJobs(rows);}}).catch(()=>undefined);};
    poll();const timer=setInterval(poll,5000);
    return()=>{alive=false;clearInterval(timer);};
  },[native]);
  if(!native)return null;
  const run=async(action:()=>Promise<unknown>)=>{setBusy(true);setError('');try{await action();await refresh();}catch(e){setError(String((e as Error)?.message||e).slice(0,200));}finally{setBusy(false);}};
  const send=()=>{
    const to=number.trim();const message=body.trim();const at=parseSmsSchedule(time);
    if(!validSmsNumber(to)||!message||message.length>1000||!at){setError('Enter an international number, a message, and a valid local date/time within 30 days.');return;}
    Alert.alert('Schedule this SMS?',`${to}\n${new Date(at).toLocaleString()}\n\n${message}\n\nCarrier charges may apply. Android may deliver the alarm late. Cancel in Atlantis before it is submitted.`,[
      {text:'Cancel',style:'cancel'},{text:'Schedule SMS',onPress:()=>{void run(async()=>{await permission(true,watch);await native.schedule(to,message,at,watch);setBody('');setTime('');});}}
    ]);
  };
  const watchOnly=()=>{
    const to=number.trim();
    if(!validSmsNumber(to)){setError('Enter a number starting with + and country code.');return;}
    Alert.alert('Watch for an SMS from this number?',`${to}\nAtlas will check incoming sender numbers for seven days. It does not store incoming message contents or reply automatically.`,[
      {text:'Cancel',style:'cancel'},{text:'Watch',onPress:()=>{void run(async()=>{await permission(false,true);await native.watch(to);});}}
    ]);
  };
  const input=[styles.input,{borderColor:colors.border,color:colors.text}];
  return <View style={[styles.card,{borderColor:colors.border,backgroundColor:colors.surface}]}>
    <Text style={[styles.heading,{color:colors.text}]}>Scheduled SMS and reply alerts</Text>
    <Text style={{color:colors.textSecondary}}>Send one approved SMS even while Atlantis is closed, or watch for an expected sender. Uses the phone's default SMS subscription; other messaging apps are not supported. Jobs more than 30 minutes late expire rather than send unexpectedly.</Text>
    <TextInput style={input} value={number} onChangeText={setNumber} keyboardType="phone-pad" placeholder="+15551234567" placeholderTextColor={colors.textMuted}/>
    <TextInput style={input} value={body} onChangeText={setBody} maxLength={1000} multiline placeholder="Message to send" placeholderTextColor={colors.textMuted}/>
    <TextInput style={input} value={time} onChangeText={setTime} placeholder="YYYY-MM-DD HH:mm (local)" placeholderTextColor={colors.textMuted}/>
    <View style={styles.row}><Text style={{color:colors.text}}>Alert on reply for seven days</Text><Switch accessibilityLabel="Watch this message" value={watch} onValueChange={setWatch}/></View>
    <Button title="Review and schedule SMS" disabled={busy} onPress={send}/>
    <Button title="Watch for reply without sending" variant="outline" disabled={busy} onPress={watchOnly}/>
    {!!error&&<Text style={{color:colors.error}}>{error}</Text>}
    {jobs.map(j=><View key={j.id} style={[styles.job,{borderColor:colors.border}]}>
      <Text style={{color:colors.text}}>{j.to} - {j.status}</Text>
      <Text style={{color:colors.textSecondary}}>{new Date(j.at).toLocaleString()}</Text>
      {!!j.body&&<Text style={{color:colors.textSecondary}}>{j.body}</Text>}
      {!!j.repliedAt&&<Text style={{color:colors.primary}}>Reply detected {new Date(j.repliedAt).toLocaleString()}</Text>}
      {!!j.watchUntil&&!j.repliedAt&&<Text style={{color:colors.textMuted}}>Watching until {new Date(j.watchUntil).toLocaleString()}</Text>}
      {j.status!=='sending'&&<Button size="small" variant="outline" title={j.status==='pending'?'Cancel scheduled SMS':'Remove / stop watching'} disabled={busy} onPress={()=>{void run(()=>native.remove(j.id));}}/>}
    </View>)}
  </View>;
}

const styles=StyleSheet.create({card:{gap:9,padding:12,borderWidth:1,borderRadius:12},heading:{fontSize: FONT_SIZE.title},row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},job:{gap:5,paddingVertical:8,borderTopWidth:1},input:{borderWidth:1,borderRadius:8,padding:10}});

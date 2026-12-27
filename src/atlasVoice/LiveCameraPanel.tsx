import { logIgnored } from '../utils/logIgnored';
import React,{useEffect,useRef,useState} from 'react';
import {AppState,PermissionsAndroid,Platform,StyleSheet,Text,TouchableOpacity,View,requireNativeComponent,type ViewProps} from 'react-native';
import {useTheme} from '../theme';
import {useChatStore} from '../stores/chatStore';
import {useRemoteServerStore} from '../stores/remoteServerStore';
import {useAuthStore} from '../stores/authStore';
import {closeLiveCamera,liveCameraAvailable,liveCameraStatus,openLiveCamera,observeLiveScene,sceneObservationSupported} from './liveCameraSession';
import {speak} from './tts';
import {useAtlasVoiceStore} from './store';
import {DesktopLivePanel} from './DesktopLivePanel';
import {desktopFramesAvailable} from './desktopFrames';
import { FONT_SIZE } from '../constants';

type CameraProps=ViewProps&{sessionId:string;front:boolean;enabled:boolean};
const Preview=Platform.OS==='android'&&liveCameraAvailable()?requireNativeComponent<CameraProps>('AtlasLiveCameraView'):null;
function PhoneLivePanel({supportsVision,onClose,canObserve=true,canSpeak=false}:{supportsVision:boolean;onClose:()=>void;canObserve?:boolean;canSpeak?:boolean}){
  const {colors}=useTheme();
  const conversationId=useChatStore(s=>s.activeConversationId);
  const remote=useRemoteServerStore(s=>!!s.activeRemoteTextModelId);
  const locked=useAuthStore(s=>s.isEnabled&&s.isLocked);
  const [session,setSession]=useState('');
  const [front,setFront]=useState(false);
  const [observe,setObserve]=useState(false);
  const [comment,setComment]=useState(false);
  const [scene,setScene]=useState('');
  const activity=useRef({canObserve,canSpeak,comment});
  activity.current={canObserve,canSpeak,comment};
  const [status,setStatus]=useState('Requesting camera permission…');
  const [permission,setPermission]=useState(false);
  const [foreground,setForeground]=useState(AppState.currentState==='active');
  useEffect(()=>{
    const sub=AppState.addEventListener('change',state=>setForeground(state==='active'));
    return()=>sub.remove();
  },[]);
  useEffect(()=>{
    if(![Preview,!remote,!locked,supportsVision].every(Boolean))return;
    let cancelled=false;
    void PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA).then(result=>{
      if(cancelled)return;
      const granted=result===PermissionsAndroid.RESULTS.GRANTED;
      setPermission(granted);setStatus(granted?'Starting camera…':'Camera permission was not granted.');
    }).catch(()=>{if(!cancelled)setStatus('Camera permission unavailable.');});
    return()=>{cancelled=true;setPermission(false);};
  },[remote,locked,supportsVision]);
  useEffect(()=>{
    if(![Preview,!remote,!locked,supportsVision,foreground,permission].every(Boolean)){setSession('');return;}
    const id=openLiveCamera(conversationId);
    setSession(id);
    return()=>closeLiveCamera(id);
  },[conversationId,remote,locked,supportsVision,foreground,permission]);
  useEffect(()=>{
    if(!session)return;
    let alive=true;
    const poll=()=>{void liveCameraStatus(session).then(s=>{if(alive)setStatus(s==='ready'?'Live camera - local only':s==='starting'?'Starting camera…':s);}).catch(()=>{if(alive)setStatus('Camera unavailable');});};
    poll();const timer=setInterval(poll,1000);
    return()=>{alive=false;clearInterval(timer);};
  },[session]);
  const enabled=[Preview,session,!remote,!locked,supportsVision,foreground,permission].every(Boolean);
  useEffect(()=>{
    setScene('');
    if(!enabled||!observe||!conversationId||!session)return;
    let alive=true;let timer:ReturnType<typeof setTimeout>;let lastSpoken=0;
    const tick=async()=>{
      const started=Date.now();
      try{
        if(activity.current.canObserve&&sceneObservationSupported()){
          const result=await observeLiveScene(session,conversationId,()=>alive&&activity.current.canObserve);
          if(alive&&result){
            setScene(result.scene);
            if(result.change&&activity.current.comment&&activity.current.canSpeak&&!useAtlasVoiceStore.getState().speakingKey&&Date.now()-lastSpoken>=10000){
              lastSpoken=Date.now();speak(result.change);
            }
          }
        }
      }catch (skippedError) { /* Camera/model availability can change during a call. Try the next fresh frame. */ logIgnored('LiveCameraPanel.tsx line 71')(skippedError); }
      if(alive)timer=setTimeout(()=>{ tick(); },Math.max(1000,Math.min(5000,(Date.now()-started)/2)));
    };
    void tick();return()=>{alive=false;clearTimeout(timer);};
  },[enabled,observe,session,conversationId,front]);
  const note=!Preview?'Live camera is unavailable in this build.':remote?'Choose a local vision model. Remote models cannot receive live camera frames.':!supportsVision?'Choose a vision-capable local model.':locked||!foreground?'Camera paused.':status;
  return <View style={s.container} testID="live-camera-panel">
    {enabled&&Preview?<Preview style={s.preview} sessionId={session} enabled front={front}/>:<View style={[s.preview,{backgroundColor:colors.surface}]}/>}
    <Text style={[s.note,{color:colors.textSecondary}]}>{note}</Text>
    <Text style={[s.note,{color:colors.textMuted}]}>A fresh frame is available about every second. The local model uses the latest image when answering. Photos are not added to the transcript.</Text>
    {!!scene&&<Text style={[s.note,{color:colors.textSecondary}]} numberOfLines={3}>{scene}</Text>}
    {enabled&&<View style={s.row}>
      <TouchableOpacity accessibilityRole="switch" accessibilityState={{checked:observe}} onPress={()=>{setObserve(v=>!v);setScene('');}}><Text style={{color:colors.primary}}>{observe?'Observe changes: on':'Observe changes: off'}</Text></TouchableOpacity>
      {observe&&<TouchableOpacity accessibilityRole="switch" accessibilityState={{checked:comment}} onPress={()=>setComment(v=>!v)}><Text style={{color:colors.primary}}>{comment?'Speak changes: on':'Speak changes: off'}</Text></TouchableOpacity>}
    </View>}
    {observe&&!sceneObservationSupported()&&<Text style={[s.note,{color:colors.textMuted}]}>Automatic observation requires a loaded GGUF vision model on a compatible backend. You can still ask about the current frame.</Text>}
    <View style={s.row}>
      <TouchableOpacity disabled={!enabled} accessibilityRole="button" onPress={()=>setFront(v=>!v)} testID="live-camera-flip"><Text style={{color:enabled?colors.primary:colors.textMuted}}>Switch camera</Text></TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" onPress={onClose} testID="live-camera-off"><Text style={{color:colors.primary}}>Camera off</Text></TouchableOpacity>
    </View>
  </View>;
}
type PanelProps={supportsVision:boolean;onClose:()=>void;canObserve?:boolean;canSpeak?:boolean};
/** The phone uses its native camera; the Windows app shows the webcam or the screen. */
export function LiveCameraPanel(props:PanelProps){
  return Platform.OS!=='android'&&desktopFramesAvailable()?<DesktopLivePanel supportsVision={props.supportsVision} onClose={props.onClose}/>:<PhoneLivePanel {...props}/>;
}
const s=StyleSheet.create({container:{flex:1,alignSelf:'stretch',minHeight:180,gap:5},preview:{flex:1,minHeight:120,borderRadius:12,overflow:'hidden'},note:{fontSize: FONT_SIZE.small,textAlign:'center'},row:{flexDirection:'row',justifyContent:'space-around',paddingVertical:8}});

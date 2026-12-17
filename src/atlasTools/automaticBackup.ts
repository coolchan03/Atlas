import { logIgnored } from '../utils/logIgnored';
import {AppState, NativeModules, Platform} from 'react-native';
import {pickDirectory} from '@react-native-documents/picker';
import * as Keychain from 'react-native-keychain';
import {create} from 'zustand';
import {persist, createJSONStorage} from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {useAuthStore} from '../stores/authStore';
import {exportBackup} from './backup';
import {automaticBackupDue, type BackupInterval, type BackupSchedule} from './automaticBackupPolicy';

const SERVICE = 'atlas.automatic.backup.password';
type Destination = {validate(uri:string):Promise<boolean>;writeEncrypted(uri:string,path:string,name:string):Promise<string>};
const bridge = (): Destination | undefined => Platform.OS === 'android' ? NativeModules.AtlasBackupDestination : undefined;
export const supportsAutomaticBackup = () => !!bridge()?.writeEncrypted;
interface State extends BackupSchedule {lastError: string; lastName: string}
const initial: State = {enabled:false, uri:'', intervalDays:7, configuredAt:0, lastSuccess:0, lastAttempt:0, lastError:'', lastName:''};
export const useAutomaticBackup = create<State>()(persist(() => initial, {
  name:'atlas-automatic-backup', storage:createJSONStorage(() => AsyncStorage),
}));
let busy = false;
let configuring = false;

export async function configureAutomaticBackup(password:string, intervalDays:BackupInterval):Promise<boolean> {
  if (busy || configuring) throw new Error('A backup operation is already running.');
  if (!bridge() || password.length < 12 || ![1,3,7,30].includes(intervalDays)) throw new Error('Choose a supported interval and a password of at least 12 characters.');
  configuring = true;
  try {
    const folder = await pickDirectory({requestLongTermAccess:true});
    if (folder.bookmarkStatus !== 'success') throw new Error('The selected folder does not support long-term access.');
    await bridge()!.validate(folder.uri);
    const credential = await Keychain.setGenericPassword('backup', password, {service:SERVICE, accessible:Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY});
    if (!credential) throw new Error('Could not save the backup credential securely.');
    useAutomaticBackup.setState({...initial, enabled:true, uri:folder.uri, intervalDays, configuredAt:Date.now()});
    try{await NativeModules.AtlasBackgroundScheduler?.configure('backup',true);}catch (skippedError) { /* Foreground scheduling remains available. */ logIgnored('automaticBackup.ts line 34')(skippedError); }
    return true;
  } finally {configuring = false;}
}
export async function disableAutomaticBackup():Promise<void> {
  if (busy || configuring) throw new Error('Finish the current backup before disabling it.');
  useAutomaticBackup.setState({...initial});
  await NativeModules.AtlasBackgroundScheduler?.configure('backup',false).catch(()=>undefined);
  await Keychain.resetGenericPassword({service:SERVICE});
}
export async function runAutomaticBackup(force = false, backgroundGuard?:()=>Promise<boolean>):Promise<string | null> {
  const unlocked=async()=>{
    const auth=useAuthStore.getState();
    if(backgroundGuard)return !auth.isEnabled&&await backgroundGuard();
    return AppState.currentState==='active'&&(!auth.isEnabled||!auth.isLocked);
  };
  if (busy || configuring || !useAutomaticBackup.persist.hasHydrated() || !useAuthStore.persist.hasHydrated() || !await unlocked()) return null;
  const auth = useAuthStore.getState();
  if (auth.isEnabled && auth.isLocked) return null;
  const s = useAutomaticBackup.getState();
  if (busy || configuring || !s.enabled || (!force && !automaticBackupDue(s, Date.now()))) return null;
  const native = bridge();
  if (!native) return null;
  busy = true;
  useAutomaticBackup.setState({lastAttempt:Date.now(),lastError:''});
  try {
    const creds = await Keychain.getGenericPassword({service:SERVICE});
    if (!creds || creds.password.length < 12) throw new Error('Backup password is unavailable. Configure the schedule again.');
    await native.validate(s.uri);
    const name = await exportBackup(creds.password, undefined, async (path,n) => {
      if (!await unlocked()) throw new Error('Atlantis locked during backup. Retry while unlocked.');
      return native.writeEncrypted(s.uri, path, n);
    });
    if (!name) throw new Error('The destination did not confirm the backup.');
    useAutomaticBackup.setState({lastSuccess:Date.now(),lastName:name,lastError:''});
    return name;
  } catch (e) {
    // Avoid storing raw provider URI, file paths or secrets in the error history.
    useAutomaticBackup.setState({lastError:'Automatic backup failed. Check the selected folder, permission, free space and password, then retry.'});
    if (force) throw e;
    return null;
  } finally {busy = false;}
}
export function startAutomaticBackup():()=>void {
  const check = () => { void runAutomaticBackup().catch(() => undefined); };
  const sub = AppState.addEventListener('change', s => { if (s === 'active') check(); });
  const initialCheck = setTimeout(check, 10000);
  const timer = setInterval(check,60000);
  return () => {sub.remove();clearTimeout(initialCheck);clearInterval(timer);};
}

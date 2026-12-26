import { logIgnored } from '../utils/logIgnored';
import {AppState, NativeModules, Platform} from 'react-native';
import {pickDirectory} from '@react-native-documents/picker';
import * as Keychain from 'react-native-keychain';
import {useAuthStore} from '../stores/authStore';
import {exportBackup} from './backup';
import {automaticBackupDue, type BackupInterval} from './automaticBackupPolicy';
import {initial, useAutomaticBackup} from './automaticBackupStore';

export {initial, markRestoreVerified, useAutomaticBackup} from './automaticBackupStore';

const SERVICE = 'atlas.automatic.backup.password';
type Destination = {validate(uri:string):Promise<boolean>;writeEncrypted(uri:string,path:string,name:string):Promise<string>};
const bridge = (): Destination | undefined => Platform.OS === 'android' ? NativeModules.AtlasBackupDestination : undefined;
export const supportsAutomaticBackup = () => !!bridge()?.writeEncrypted;

/** Actionable messages kept in state so the person sees why a backup did not run. */
export const DESTINATION_UNWRITABLE_MESSAGE = 'The backup folder is not writable. Allow write access for that folder or choose a different writable folder, then retry.';
export const BACKUP_NOT_CONFIRMED_MESSAGE = 'The backup folder did not confirm the saved file. Check that the folder is writable and has free space, then retry.';
export const BACKUP_FAILED_MESSAGE = 'Automatic backup failed. Check the selected folder, permission, free space and password, then retry.';

let busy = false;
let configuring = false;

/** True only when the destination bridge confirms the folder is still writable. Other results and errors reject. */
async function ensureWritableDestination(native: Destination, uri: string): Promise<void> {
  try {
    if (await native.validate(uri) === true) return;
  } catch (error) {
    const detail = error instanceof Error && error.message ? ` ${error.message}` : '';
    throw new Error(`${DESTINATION_UNWRITABLE_MESSAGE}${detail}`);
  }
  throw new Error(DESTINATION_UNWRITABLE_MESSAGE);
}

/** Plain message for state.lastError: never stores a provider URI, file path or secret. */
function backupFailureMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : '';
  if (message.startsWith(DESTINATION_UNWRITABLE_MESSAGE) || message === DESTINATION_UNWRITABLE_MESSAGE) return DESTINATION_UNWRITABLE_MESSAGE;
  if (message === BACKUP_NOT_CONFIRMED_MESSAGE) return BACKUP_NOT_CONFIRMED_MESSAGE;
  if (/writ|permission|read-only|denied|revoked|space/i.test(message)) return DESTINATION_UNWRITABLE_MESSAGE;
  return BACKUP_FAILED_MESSAGE;
}

export async function configureAutomaticBackup(password:string, intervalDays:BackupInterval):Promise<boolean> {
  if (busy || configuring) throw new Error('A backup operation is already running.');
  const native = bridge();
  if (!native || !native.validate || password.length < 12 || ![1,3,7,30].includes(intervalDays)) throw new Error('Choose a supported interval and a password of at least 12 characters.');
  configuring = true;
  try {
    const folder = await pickDirectory({requestLongTermAccess:true});
    if (folder.bookmarkStatus !== 'success') throw new Error('The selected folder does not support long-term access.');
    await ensureWritableDestination(native, folder.uri);
    const credential = await Keychain.setGenericPassword('backup', password, {service:SERVICE, accessible:Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY});
    if (!credential) throw new Error('Could not save the backup credential securely.');
    const previous = useAutomaticBackup.getState();
    useAutomaticBackup.setState({...initial, lastVerifiedRestore:previous.lastVerifiedRestore, enabled:true, uri:folder.uri, intervalDays, configuredAt:Date.now()});
    try{await NativeModules.AtlasBackgroundScheduler?.configure('backup',true);}catch (skippedError) { /* Foreground scheduling remains available. */ logIgnored('automaticBackup.ts line 34')(skippedError); }
    return true;
  } finally {configuring = false;}
}
export async function disableAutomaticBackup():Promise<void> {
  if (busy || configuring) throw new Error('Finish the current backup before disabling it.');
  useAutomaticBackup.setState({...initial, lastVerifiedRestore:useAutomaticBackup.getState().lastVerifiedRestore});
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
    await ensureWritableDestination(native, s.uri);
    const name = await exportBackup(creds.password, undefined, async (path,n) => {
      if (!await unlocked()) throw new Error('Atlantis locked during backup. Retry while unlocked.');
      return native.writeEncrypted(s.uri, path, n);
    });
    if (!name) throw new Error(BACKUP_NOT_CONFIRMED_MESSAGE);
    useAutomaticBackup.setState({lastSuccess:Date.now(),lastName:name,lastError:''});
    return name;
  } catch (e) {
    // Keep the last successful backup intact, and store one safe message the person can act on.
    useAutomaticBackup.setState({lastError:backupFailureMessage(e)});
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

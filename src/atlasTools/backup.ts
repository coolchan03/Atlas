import { logIgnored } from '../utils/logIgnored';
import { parseRecord, projectIdsFrom } from './backupRecords';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NativeModules, Platform } from 'react-native';

export function portableCrypto() {
  const mod = NativeModules.AtlasDevice;
  if (Platform.OS !== 'android' || !mod?.encryptPortableBackup || !mod?.decryptPortableBackup) {
    throw new Error('Portable encrypted backups require the updated Android Atlantis build.');
  }
  return mod as { encryptPortableBackup(text: string, password: string): Promise<string>; decryptPortableBackup(text: string, password: string): Promise<string> };
}
import RNFS from 'react-native-fs';
import { pick, saveDocuments, types } from '@react-native-documents/picker';
import { resolvePickedFileUri } from '../utils/resolvePickedFileUri';
import { collectProjectFiles, restoreProjectFiles, validateProjectFiles } from './projectBackupFiles';
import type { ProjectBackupFile } from './projectBackupFiles';
import { rehydrateStores } from './storeRegistry';
import { keepThisDevice } from './deviceSettings';
import { useBackupReminder } from './backupReminder';
import { isSealedBackup, openBackup, writeBackupPieces } from './backupParts';
import { backupJsonPieces, utf8Bytes } from './backupJsonStream';
import { readSealedBackupJson } from './backupFileStream';
import { livePinScope, publicPinStorage } from '../pins/privacy';
import {isBackupScope,keyInBackupScope,restoreScope,validateScopedBackup,type BackupScope} from './backupScopes';
import { pickSavedName } from '../utils/savePicker';

/**
 * Backup = every saved app setting in one JSON file: agents and their lessons, projects,
 * chats, learning history, voice and search settings, app settings.
 * Password-encrypted archives include project knowledge-base files and searchable chunks.
 * Plain JSON exports omit private content, project documents and downloaded models.
 */
const MAGIC = 'OffGridAtlasBackup';
import { sanitizeBackupValue, stripProtectedDerivatives } from './backupKeys';
import { markRestoreVerified } from './automaticBackupStore';

export { sanitizeBackupValue };
function portableStoreValue(key: string, raw: string): string | null {
  const clean = sanitizeBackupValue(raw);
  const safe = clean && stripProtectedDerivatives(key, clean);
  if (!safe) return null;
  if (key !== 'local-llm-project-storage' && key !== 'local-llm-chat-storage') return safe;
  try {
    const parsed = JSON.parse(safe);
    const isChats = key === 'local-llm-chat-storage';
    const collection = isChats ? 'conversations' : 'projects';
    if (!Array.isArray(parsed?.state?.[collection])) return null;
    const { isLockedChatBlob } = require('../stores/encryptedChatStorage');
    // Protected projects are device-bound and never exported. A locked chat travels only as
    // its title-less placeholder plus ciphertext: never with readable messages or a title.
    const { isPortableProjectBlob } = require('../stores/protectedProjectStorage');
    parsed.state[collection] = parsed.state[collection].flatMap((item: any) => {
      // Incognito chats are session-only, even in password-protected backups. Never let a
      // backup become a persistence path for a conversation the user asked not to retain.
      if (isChats && item.isPrivate) return [];
      if (!item.pinVerifier && !item.protectedBlob) return [item];
      // A protected project travels only as a PIN-sealed portable blob with no readable fields.
      if (!isChats) {
        return item.pinVerifier && isPortableProjectBlob(item.protectedBlob) ? [{
          id: item.id, name: 'Locked project', description: '', systemPrompt: '', createdAt: item.createdAt,
          updatedAt: item.updatedAt, pinVerifier: item.pinVerifier, protectedBlob: item.protectedBlob,
        }] : [];
      }
      if (!item.pinVerifier || !isLockedChatBlob(item.protectedBlob)) return [];
      return [{ ...item, title: 'Locked conversation', messages: [] }];
    });
    return JSON.stringify(parsed);
  } catch { return null; }
}

/** PIN-locked chats that a password backup can only carry as device-bound ciphertext (restorable on this phone only). */
export function lockedChatsNotOpen(): number {
  try {
    const { useChatStore } = require('../stores/chatStore');
    return useChatStore.getState().conversations
      .filter((c: any) => c.pinVerifier && !(Array.isArray(c.messages) && c.messages.length > 0)).length;
  } catch { return 0; }
}

/** Largest backup written, in MB. A password backup is sealed in slices (backupParts.ts), so it can hold far more than a plain one. */
const EXPORT_LIMIT_MB = { plain: 50, encrypted: 120 };
/** Largest backup file read, in MB. A sealed file is about a third bigger than the text inside it. */
const IMPORT_LIMIT_MB = { plain: 50, encrypted: 170 };

function assertBackupSize(bytes: number, encrypted: boolean): void {
  const limitMb = encrypted ? EXPORT_LIMIT_MB.encrypted : EXPORT_LIMIT_MB.plain;
  if (bytes <= limitMb * 1024 * 1024) return;
  const kind = encrypted ? 'password-protected' : 'plain';
  const hint = encrypted ? ' or leave out some project files' : '';
  throw new Error(`Backup is ${(bytes / 1048576).toFixed(1)} MB, over the ${limitMb} MB limit for ${kind} backups. Nothing was changed. Export fewer conversations${hint}.`);
}

async function appendPortableBackupStores(safe: [string, string][], password?: string, scope?: BackupScope): Promise<void> {
  if (password && !scope) {
    const { encryptedChatStorage } = require('../stores/encryptedChatStorage');
    const chatJson = await encryptedChatStorage.getItem('local-llm-chat-storage');
    if (chatJson) {
      const sanitized = portableStoreValue('local-llm-chat-storage', chatJson);
      if (sanitized) {
        // Locked chats stay locked in the backup. Ones open right now are re-sealed with a key
        // derived from their PIN, so they can move to a new phone and open there with that PIN.
        // Ones still locked keep their on-phone ciphertext (restorable on this phone only).
        const parsed = parseRecord(sanitized, 'Chat storage');
        if (!Array.isArray(parsed?.state?.conversations)) throw new Error('Chat storage has no conversations list. Nothing was changed.');
        const { openLockedChatsForBackup } = require('../stores/encryptedChatStorage');
        const portable: any[] = await openLockedChatsForBackup();
        const ids = new Set(portable.map((c) => c.id));
        parsed.state.conversations = [...parsed.state.conversations.filter((c: any) => !ids.has(c.id)), ...portable];
        safe.push(['local-llm-chat-storage', JSON.stringify(parsed)]);
      }
    }
  }
  if (password && !scope) {
    // Unlocked protected projects go in sealed with their own PIN (record, documents and study
    // outputs), so they can be restored on a new phone. Locked ones cannot be sealed portably.
    const { openProtectedProjectsForBackup } = require('../stores/protectedProjectStorage');
    const portable: any[] = await openProtectedProjectsForBackup();
    const index = safe.findIndex(([key]) => key === 'local-llm-project-storage');
    if (portable.length && index >= 0) {
      const parsed = parseRecord(safe[index][1], 'Project storage');
      if (!Array.isArray(parsed?.state?.projects)) throw new Error('Project storage has no projects list. Nothing was changed.');
      parsed.state.projects = [...parsed.state.projects, ...portable];
      safe[index] = ['local-llm-project-storage', JSON.stringify(parsed)];
    }
  }
}

function validateBackupRequest(password?:string,scope?:BackupScope):void {
  if(scope!==undefined&&(!isBackupScope(scope)||!password))throw new Error('Selective backups must be password-encrypted.');
  if(password!==undefined&&password.length<12)throw new Error('Encrypted backups require a password of at least 12 characters.');
}
export async function exportBackup(password?: string, scope?:BackupScope, destination?: (path:string,name:string)=>Promise<string>): Promise<string | null> {
  if (destination && !password) throw new Error('Automatic backups must be encrypted.');
  validateBackupRequest(password,scope);
  // Device-bound encrypted chats cannot be decrypted after transfer to a new
  // phone. Do not export legacy plaintext chat records into readable backups.
  const keys = (await AsyncStorage.getAllKeys()).filter((k) =>
    k !== 'local-llm-chat-storage' && keyInBackupScope(k,scope));
  const pairs = await AsyncStorage.multiGet(keys);
  const safe = pairs.flatMap(([key, value]) => {
    if (value == null) return [];
    const filtered = key === 'atlas-pins' ? publicPinStorage(value, livePinScope()) : value;
    const sanitized = filtered === null ? null : portableStoreValue(key, filtered);
    return sanitized == null ? [] : [[key, sanitized] as [string, string]];
  });
  await appendPortableBackupStores(safe, password, scope);
  // Only encrypted backups may carry original project files. Include the original
  // file bytes, searchable chunks, enabled flag and stable project ID together.
  const projectRecord = safe.find(([key]) => key === 'local-llm-project-storage')?.[1];
  const projectIds: string[] = projectRecord ? projectIdsFrom(projectRecord) : [];
  const projectFiles: ProjectBackupFile[] = password && !scope ? await collectProjectFiles(projectIds) : [];
  if(scope&&!safe.length)throw new Error('There are no saved items in this backup selection.');
  const data = { format: MAGIC, version: password ? 2 : 1, createdAt: new Date().toISOString(),
    items: Object.fromEntries(safe), ...(password ? { projectFiles } : {}), ...(scope?{scope}:{}) };
  const stamp = new Date().toISOString().replace(/[:T.]/g, '-').replace(/Z$/, '');
  const name = `OffGridAtlas-backup-${scope?["", String(scope), "-"].join(""):''}${stamp}.${password ? 'atlasbackup' : 'json'}`;
  const path = `${RNFS.CachesDirectoryPath}/${name}`;
  // Count the pieces before writing (the v2 cipher authenticates the position and total of each piece).
  // Serialize again directly to the file; no complete serialized or encrypted archive is held.
  let bytes=0,total=0;
  for(const piece of backupJsonPieces(data)){
    bytes+=utf8Bytes(piece);total++;
    assertBackupSize(bytes,!!password);
  }
  try {
    await writeBackupPieces(backupJsonPieces(data),total,{
      password,crypto:password?portableCrypto():undefined,
      write:(piece,first)=>first?RNFS.writeFile(path,piece,'utf8'):RNFS.appendFile(path,piece,'utf8'),
    });
    const savedName = destination
      ? await destination(path, name)
      : await pickSavedName(saveDocuments({ sourceUris: [`file://${path}`], mimeType: password ? 'application/octet-stream' : 'application/json', fileName: name, copy: true }), name);
    if(!savedName)return null;
    // Only when the person actually saved it. A failure to note it must never fail the backup.
    try { if(!scope)useBackupReminder.getState().markBackedUp(); } catch (skippedError) { /* the reminder just stays on */ logIgnored('backup.ts line 166')(skippedError); }
    return savedName;
  } finally {
    await RNFS.unlink(path).catch(() => undefined);
  }
}

/** Lets the person pick a backup file, checks its size and decrypts it when it is encrypted. Null when nothing was picked. */
async function chooseBackupFile():Promise<{path:string;bytes:number}|null>{
  const files = await pick({ mode: 'open', type: [types.json, types.plainText, types.allFiles], allowMultiSelection: false });
  if (!files?.length) return null;
  const local = await resolvePickedFileUri(files[0].uri, files[0].name || 'backup.json');
  const stat = await RNFS.stat(local.replace(/^file:\/\//, ''));
  // Never parse unbounded attacker-controlled JSON into the app's memory. A file named like a password backup may be bigger, but is
  // held to the plain limit again once it is read and turns out not to be one.
  const bytes = Number(stat.size);
  const sealedName = /\.atlasbackup$/i.test(files[0].name || '');
  const limitMb = sealedName ? IMPORT_LIMIT_MB.encrypted : IMPORT_LIMIT_MB.plain;
  if (!Number.isSafeInteger(bytes) || bytes < 0 || bytes > limitMb * 1024 * 1024)
    throw new Error(`Backup size is invalid or exceeds the ${limitMb} MB import limit.`);
  return {path:local.replace(/^file:\/\//,''),bytes};
}
async function readBackupText(file:{path:string;bytes:number},password?:string):Promise<{text:string;encrypted:boolean}>{
  const {path,bytes}=file;
  const text=await RNFS.readFile(path,'utf8');
  const encrypted = isSealedBackup(text);
  if (!encrypted && bytes > IMPORT_LIMIT_MB.plain * 1024 * 1024)
    throw new Error(`Backup size is invalid or exceeds the ${IMPORT_LIMIT_MB.plain} MB import limit.`);
  if (encrypted && !password) throw new Error('This encrypted backup requires its password.');
  if (!encrypted && password) throw new Error('Selected backup is not encrypted.');
  return { text: encrypted ? await openBackup(text, password!, portableCrypto()) : text, encrypted };
}

export async function pickBackupText(password?:string):Promise<{text:string;encrypted:boolean}|null>{
  const file=await chooseBackupFile();return file?readBackupText(file,password):null;
}
async function readPortableBackup(password?: string): Promise<{ data: any; encrypted: boolean } | null> {
  const file=await chooseBackupFile();if(!file)return null;
  let data:any,encrypted:boolean;
  if(typeof RNFS.read==='function'&&file.bytes>=15&&await RNFS.read(file.path,15,0,'utf8')==='atlasbackup:v2:'){
    if(!password)throw new Error('This encrypted backup requires its password.');
    data=await readSealedBackupJson({read:(offset,length)=>RNFS.read(file.path,length,offset,'utf8'),bytes:file.bytes},{password,crypto:portableCrypto()},EXPORT_LIMIT_MB.encrypted*1048576);
    encrypted=true;
  }else{
    const picked=await readBackupText(file,password);encrypted=picked.encrypted;
    try { data=JSON.parse(picked.text); }
    catch { throw new Error('This file is damaged: it is not a readable Atlantis backup. Nothing was changed.'); }
  }
  if (data?.format !== MAGIC || ![1, 2].includes(data.version) || !data.items ||
      typeof data.items !== 'object' || Array.isArray(data.items))
    throw new Error('This is not a supported Atlantis backup file.');
  validateScopedBackup(data,encrypted);
  return {data,encrypted};
}

/** Adds this phone's protected projects / locked chats that the restored list does not have. */
export async function keepDeviceProtected(key: string, restored: string): Promise<string> {
  // Hardware settings (backend, threads, GPU layers, cache, context) and the model list stay
  // this device's own: a phone's NPU setting restored on a tablet stopped every model loading.
  if (key === 'local-llm-app-storage') return keepThisDevice(await AsyncStorage.getItem(key), restored);
  if (key !== 'local-llm-project-storage' && key !== 'local-llm-chat-storage') return restored;
  const collection = key === 'local-llm-chat-storage' ? 'conversations' : 'projects';
  try {
    const current = key === 'local-llm-chat-storage'
      ? await require('../stores/encryptedChatStorage').encryptedChatStorage.getItem(key)
      : await AsyncStorage.getItem(key);
    const mine = current ? JSON.parse(current)?.state?.[collection] : null;
    if (!Array.isArray(mine)) return restored;
    const parsed = JSON.parse(restored);
    const have = new Set(parsed.state[collection].map((x: any) => x.id));
    const keep = mine.filter((x: any) => x.pinVerifier && x.protectedBlob && !have.has(x.id));
    if (!keep.length) return restored;
    parsed.state[collection] = [...parsed.state[collection], ...keep];
    return JSON.stringify(parsed);
  } catch { return restored; }
}

/** Opens a backup file and says what is in it. Changes nothing on this phone. */
export async function checkBackup(password?: string): Promise<string | null> {
  const source = await readPortableBackup(password);
  if (!source) return null;
  const { describeBackup, formatBackupReport } = require('./backupSummary');
  const { testRestore, formatRestoreTest } = require('./backupRestoreTest');
  const result = testRestore(source.data);
  if (result.ok) {
    // A passed scratch restore test is recorded separately from the last successful backup.
    try { markRestoreVerified(Date.now()); }
    catch (skippedError) { /* the restore test result is still shown */ logIgnored('backup.ts line 258')(skippedError); }
  }
  return [formatBackupReport(describeBackup(source.data)), formatRestoreTest(result)].join('\n\n');
}

/** Returns the number of restored entries. The app must be closed and reopened afterwards. */
export async function importBackup(password?: string, scope?:BackupScope): Promise<number | null> {
  const source = await readPortableBackup(password);
  if (!source) return null;
  const { data, encrypted } = source;
  const selected=restoreScope(validateScopedBackup(data,encrypted),scope);
  if(selected&&!encrypted)throw new Error('Selective restore requires an encrypted backup.');
  // A backup must not create arbitrary AsyncStorage keys or reintroduce secrets.
  const pairs = Object.entries(data.items).flatMap(([key, value]) => {
    if (!keyInBackupScope(key,selected) || typeof value !== 'string') return [];
    const sanitized = portableStoreValue(key, value);
    return sanitized == null ? [] : [[key, sanitized] as [string, string]];
  });
  if (!pairs.length) throw new Error('No supported backup settings found. Only reviewed app stores are restorable; secrets and vault data are excluded.');
  if (data.version === 2 && !encrypted) throw new Error('Project document backups must be password-encrypted.');
  const projectPair = pairs.find(([key]) => key === 'local-llm-project-storage');
  if (!selected && data.version === 2 && !projectPair && data.projectFiles?.length) throw new Error('Project file backup is missing the project records.');
  const projectIds: string[] = projectPair ? projectIdsFrom(projectPair[1]) : [];
  // Validate all documents, IDs, sizes and duplicate names before changing anything.
  // Version 1 backups intentionally leave the current knowledge base alone.
  const projectFiles: ProjectBackupFile[] = !selected && data.version === 2 ? data.projectFiles : [];
  if (!selected && data.version === 2) validateProjectFiles(projectFiles, projectIds);

  // Keep local protected items, which an older portable archive may not contain.
  const merged = await Promise.all(pairs.map(async ([key, value]) => [key, await keepDeviceProtected(key, value)] as [string, string]));
  const chatPair = merged.find(([key]) => key === 'local-llm-chat-storage');
  const settingsPairs = merged.filter(([key]) => key !== 'local-llm-chat-storage');
  if (chatPair && !encrypted) throw new Error('Chat restoration requires an encrypted backup.');

  // Snapshot precisely the keys that might change. Android's AsyncStorage multiSet
  // is not a transaction; recover partial writes rather than leaving half a backup.
  const oldSettings = await AsyncStorage.multiGet(settingsPairs.map(([key]) => key));
  const { encryptedChatStorage } = require('../stores/encryptedChatStorage');
  const oldChat: string | null = chatPair ? await encryptedChatStorage.getItem('local-llm-chat-storage') : null;
  const reload = () => rehydrateStores(merged.map(([key]) => key));
  const { nearbySync } = require('../services/nearbySync');

  // Commit the SQLite document index LAST: its own restore is transactional and
  // rolls back staged file writes on failure. No fallible operations follow it.
  return nearbySync.suppressRemovals(async () => {
    let chatTouched = false;
    let settingsTouched = false;
    try {
      if (chatPair) {
        chatTouched = true;
        await encryptedChatStorage.setItem('local-llm-chat-storage', chatPair[1]);
      }
      if (settingsPairs.length) {
        settingsTouched = true;
        await AsyncStorage.multiSet(settingsPairs);
      }
      await reload();
      const docs = !selected && data.version === 2 ? await restoreProjectFiles(projectFiles, projectIds) : 0;
      return pairs.length + docs;
    } catch (error) {
      try {
        if (settingsTouched) {
          const previouslySet = oldSettings.filter((entry): entry is [string, string] => entry[1] !== null);
          const previouslyAbsent = oldSettings.filter(([, value]) => value === null).map(([key]) => key);
          if (previouslySet.length) await AsyncStorage.multiSet(previouslySet);
          if (previouslyAbsent.length) await AsyncStorage.multiRemove(previouslyAbsent);
        }
        if (chatTouched) {
          if (oldChat === null) await encryptedChatStorage.removeItem('local-llm-chat-storage');
          else await encryptedChatStorage.setItem('local-llm-chat-storage', oldChat);
        }
        await reload();
      } catch (rollback) {
        throw new Error(`Backup restore failed and rollback also failed: ${String(error)}; ${String(rollback)}`);
      }
      throw error;
    }
  });
}

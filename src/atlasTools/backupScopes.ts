import {RESTORABLE_STORE_KEYS,EXCLUDED_BACKUP_KEYS} from './backupKeys';

/** Only independent stores can be restored in isolation. Project records, their documents, chats and derived learning data are deliberately kept together. */
export const BACKUP_SCOPES = {
  preferences:{label:'Preferences and home layout',detail:'App preferences, Home widgets, chat and power settings. Keeps this device\'s models and hardware settings.',keys:['local-llm-app-storage','atlas-chat-prefs','atlas-custom-home-shortcuts-v1','atlas-low-power','atlas-off-grid','atlas-call-prefs','atlas-memory-choice-v1']},
  prompts:{label:'Saved prompts and helpers',detail:'Prompt library and custom multi-step helpers. Does not include conversation history.',keys:['atlas-saved-prompts','atlas-custom-helpers']},
  personal:{label:'Personal notes and lists',detail:'Journal entries, checklists and About me. Does not include project documents.',keys:['atlas-journal','atlas-checklists','atlas-about-me']},
} as const;
export type BackupScope=keyof typeof BACKUP_SCOPES;
export const isBackupScope=(value:unknown):value is BackupScope=>typeof value==='string'&&Object.prototype.hasOwnProperty.call(BACKUP_SCOPES,value);
export function keyInBackupScope(key:string,scope?:BackupScope):boolean {
  return RESTORABLE_STORE_KEYS.has(key)&&!EXCLUDED_BACKUP_KEYS.test(key)&&(!scope||isBackupScope(scope)&&(BACKUP_SCOPES[scope].keys as readonly string[]).includes(key));
}
export function validateScopedBackup(data:{scope?:unknown;version?:unknown;items:Record<string,unknown>;projectFiles?:unknown},encrypted:boolean):BackupScope|undefined {
  if(data.scope===undefined)return undefined;
  if(!isBackupScope(data.scope)||!encrypted||data.version!==2)throw new Error('This selective backup format is invalid.');
  const scope=data.scope;
  if(!Object.keys(data.items).length||Object.keys(data.items).some(key=>!keyInBackupScope(key,scope)))throw new Error('Selective backup contains unrelated or unsupported settings.');
  if(data.projectFiles!==undefined&&(!Array.isArray(data.projectFiles)||data.projectFiles.length))throw new Error('Selective backups cannot contain project files.');
  return scope;
}
export function restoreScope(fileScope:BackupScope|undefined,requested?:BackupScope):BackupScope|undefined {
  if(requested!==undefined&&!isBackupScope(requested))throw new Error('Unknown backup selection.');
  if(fileScope&&requested&&fileScope!==requested)throw new Error('This file contains a different backup selection.');
  return requested??fileScope;
}

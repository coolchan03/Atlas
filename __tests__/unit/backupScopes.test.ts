import {BACKUP_SCOPES,keyInBackupScope,restoreScope,validateScopedBackup} from '../../src/atlasTools/backupScopes';
const archive={version:2,scope:'prompts',items:{'atlas-saved-prompts':'{}'},projectFiles:[]};
it('limits selective archives to independent reviewed stores',()=>{
 expect(validateScopedBackup(archive,true)).toBe('prompts');
 expect(keyInBackupScope('local-llm-chat-storage','preferences')).toBe(false);
 expect(keyInBackupScope('local-llm-project-storage','personal')).toBe(false);
 expect(keyInBackupScope('atlas-saved-prompts','prompts')).toBe(true);
 for(const key of Object.keys(BACKUP_SCOPES) as Array<keyof typeof BACKUP_SCOPES>){expect(BACKUP_SCOPES[key].keys.every(k=>keyInBackupScope(k,key))).toBe(true);}
 expect(()=>validateScopedBackup({...archive,items:{...archive.items,'local-llm-chat-storage':'{}'}},true)).toThrow(/unrelated/);
 expect(()=>validateScopedBackup({...archive,projectFiles:[{}]},true)).toThrow(/project files/);
 expect(()=>validateScopedBackup(archive,false)).toThrow(/invalid/);
});
it('restores the archive scope by default and refuses a mismatched choice',()=>{
 expect(restoreScope('prompts')).toBe('prompts');
 expect(restoreScope(undefined,'personal')).toBe('personal');
 expect(()=>restoreScope('prompts','personal')).toThrow(/different/);
});

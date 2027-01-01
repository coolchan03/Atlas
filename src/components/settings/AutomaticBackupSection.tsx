import React, {useState} from 'react';
import {Text, TextInput, View, Alert, StyleSheet} from 'react-native';
import {useTheme} from '../../theme';
import {Button} from '../Button';
import {configureAutomaticBackup, disableAutomaticBackup, runAutomaticBackup, supportsAutomaticBackup, useAutomaticBackup} from '../../atlasTools/automaticBackup';
import type {BackupInterval} from '../../atlasTools/automaticBackupPolicy';
import { FONT_SIZE } from '../../constants';

export function AutomaticBackupSection() {
  const {colors} = useTheme();
  const state = useAutomaticBackup();
  const [password,setPassword] = useState('');
  const [days,setDays] = useState<BackupInterval>(7);
  const [busy,setBusy] = useState(false);
  if (!supportsAutomaticBackup()) return null;
  const perform = async (action:()=>Promise<unknown>) => {
    setBusy(true);
    try {await action();}
    catch (e) {Alert.alert('Automatic backup',String((e as Error)?.message || e).slice(0,250));}
    finally {setBusy(false);}
  };
  return <View style={[styles.card,{backgroundColor:colors.surface,borderColor:colors.border}]}>
    <Text style={[styles.heading,{color:colors.text}]}>Automatic encrypted backups</Text>
    <Text style={{color:colors.textSecondary}}>Choose a writable folder on this phone, SD card or a cloud provider that supports Android folder access. Backups can also run while Atlantis is closed where Android permits. If the app is PIN-protected, the password is unavailable, or the provider cannot be reached, the next unlocked visit catches up. Only password-encrypted files leave Atlantis.</Text>
    <Text style={{color:colors.text}}>Status: {state.enabled ? `Every ${state.intervalDays} day(s)` : 'Off'}</Text>
    {!!state.lastSuccess && <Text testID="automatic-backup-last" style={{color:colors.textSecondary}}>Last successful backup: {new Date(state.lastSuccess).toLocaleString()}{'\n'}{state.lastName}</Text>}
    <Text testID="automatic-backup-restore-test" style={{color:colors.textSecondary}}>
      {state.lastVerifiedRestore > 0
        ? `Last verified restore test: ${new Date(state.lastVerifiedRestore).toLocaleString()}`
        : 'No verified restore test yet. Check a backup from Backup to test how it restores.'}
    </Text>
    {!!state.lastError && <Text testID="automatic-backup-error" accessibilityRole="alert" style={{color:colors.error}}>{state.lastError}</Text>}
    <View style={styles.chips}>
      {([1,3,7,30] as BackupInterval[]).map(d=><Button key={d} size="small" variant="outline" disabled={busy} title={`${days===d?'Selected: ':''}${d} days`} onPress={()=>setDays(d)}/>)}
    </View>
    <Text style={{color:colors.text}}>Backup password</Text>
    <TextInput secureTextEntry value={password} onChangeText={setPassword} autoCapitalize="none" autoCorrect={false}
      placeholder="Backup password (12+ characters)" placeholderTextColor={colors.textMuted}
      style={[styles.input,{color:colors.text,borderColor:colors.border}]} accessibilityLabel="Automatic backup password" />
    <Button title={state.enabled?'Change folder or schedule':'Choose folder and enable'} disabled={busy || password.length<12}
      onPress={()=>{void perform(async()=>{await configureAutomaticBackup(password,days);setPassword('');});}}/>
    {state.enabled && <>
      <Button title="Back up now" variant="outline" disabled={busy} onPress={()=>{void perform(async()=>{const name=await runAutomaticBackup(true);if(name)Alert.alert('Backup saved',name);else Alert.alert('Backup not started','Keep Atlantis unlocked and try again.');});}}/>
      <Button title="Disable automatic backups" variant="outline" disabled={busy} onPress={()=>{void perform(disableAutomaticBackup);}}/>
    </>}
    <Text style={{color:colors.textMuted}}>Keep your password separately. Restore from an encrypted backup using the existing Restore encrypted backup action. Atlantis does not delete previous backups automatically.</Text>
  </View>;
}

const styles=StyleSheet.create({card:{gap:10,padding:12,borderWidth:1,borderRadius:12},heading:{fontSize: FONT_SIZE.title},chips:{flexDirection:'row',flexWrap:'wrap',gap:6},input:{borderWidth:1,borderRadius:8,padding:10}});

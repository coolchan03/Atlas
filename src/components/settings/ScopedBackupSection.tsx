import React,{useRef,useState} from 'react';
import {Alert,Modal,ScrollView,StyleSheet,Text,TextInput,TouchableOpacity,View} from 'react-native';
import {useTheme} from '../../theme';
import {Button} from '../Button';
import {BACKUP_SCOPES,type BackupScope} from '../../atlasTools/backupScopes';
import {exportBackup,importBackup} from '../../atlasTools/backup';
import { FONT_SIZE } from '../../constants';

type Action='export'|'restore';
export function ScopedBackupSection() {
  const {colors}=useTheme();
  const [scope,setScope]=useState<BackupScope>('preferences');
  const [action,setAction]=useState<Action|null>(null);
  const [password,setPassword]=useState('');
  const [busy,setBusy]=useState(false);
  const operation=useRef(false);
  const close=()=>{if(!operation.current){setAction(null);setPassword('');}};
  const run=async()=>{
    if(!action||operation.current||password.length<12)return;
    operation.current=true;setBusy(true);
    try {
      const result=action==='export'?await exportBackup(password,scope):await importBackup(password,scope);
      if(result!==null)Alert.alert(action==='export'?'Selected backup saved':'Selected data restored',action==='export'?String(result):`${result} selected data stores restored. All unrelated stores and documents were left unchanged. Close and reopen Atlantis if needed.`);
      setAction(null);setPassword('');
    }catch(e){if(!/cancel/i.test(String((e as Error).message)))Alert.alert('Selective backup',(e as Error).message);}
    finally{operation.current=false;setBusy(false);}
  };
  return <View style={[s.section,{borderColor:colors.border}]} testID="scoped-backups">
    <Text style={[s.heading,{color:colors.text}]}>Selective encrypted backups</Text>
    <Text style={{color:colors.textSecondary}}>Save or restore independent groups. Restore replaces only the selected stores that are present in the file. Use the full or one-project backup for chats, project documents and their linked learning data.</Text>
    {(Object.keys(BACKUP_SCOPES) as BackupScope[]).map(key=><TouchableOpacity key={key} accessibilityRole="radio" accessibilityState={{selected:scope===key}} testID={`backup-scope-${key}`} onPress={()=>setScope(key)} style={[s.option,{borderColor:scope===key?colors.primary:colors.border}]} accessibilityLabel={`${BACKUP_SCOPES[key].label}. ${BACKUP_SCOPES[key].detail}${scope === key ? ", selected" : ""}`}>
      <Text style={{color:colors.text}}>{scope===key?'Selected: ':''}{BACKUP_SCOPES[key].label}</Text>
      <Text style={{color:colors.textMuted}}>{BACKUP_SCOPES[key].detail}</Text>
    </TouchableOpacity>)}
    <View style={s.row}>
      <Button title="Back up selection" size="small" onPress={()=>{setPassword('');setAction('export');}} testID="backup-scope-export"/>
      <Button title="Restore selection" size="small" variant="outline" onPress={()=>Alert.alert('Replace selected data?',`${BACKUP_SCOPES[scope].label} will be replaced by matching data in the encrypted file. Nothing else is restored.`,[{text:'Cancel',style:'cancel'},{text:'Choose file',onPress:()=>{setPassword('');setAction('restore');}}])} testID="backup-scope-restore"/>
    </View>
    <Modal visible={action!==null} transparent animationType="fade" onRequestClose={close}>
      <View style={[s.backdrop,{backgroundColor:colors.overlay}]}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.modalCenter}>
          <View style={[s.sheet,{backgroundColor:colors.surface}]}>
            <Text style={[s.heading,{color:colors.text}]}>{action==='export'?'Encrypt selection':'Restore selection'}</Text>
            <Text style={{color:colors.textSecondary}}>{BACKUP_SCOPES[scope].label}. Password must have at least 12 characters.</Text>
            <TextInput value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder="Backup password" placeholderTextColor={colors.textMuted} style={[s.option,{color:colors.text,borderColor:colors.border}]} testID="backup-scope-password" accessibilityLabel="Backup password" />
            <View style={s.row}><Button title="Cancel" variant="outline" disabled={busy} onPress={close}/><Button title={busy?'Working…':'Continue'} disabled={busy||password.length<12} onPress={()=>{void run();}} testID="backup-scope-continue"/></View>
          </View>
        </ScrollView>
      </View>
    </Modal>
  </View>;
}
const s=StyleSheet.create({section:{padding:14,borderWidth:1,borderRadius:12,gap:10,marginVertical:10},heading:{fontSize: FONT_SIZE.subtitle},option:{borderWidth:1,borderRadius:8,padding:10,gap:4},row:{flexDirection:'row',flexWrap:'wrap',gap:10},backdrop:{flex:1},modalCenter:{flexGrow:1,justifyContent:'center',padding:20},sheet:{padding:16,borderRadius:12,gap:12}});

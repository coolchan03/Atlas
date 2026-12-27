import React, {useState} from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '../../components/Button';
import { useTheme } from '../../theme';
import { useAppStore } from '../../stores/appStore';
import { useGenerationProfiles } from '../../stores/generationProfileStore';
import type { GenerationProfile } from '../../services/generationProfiles';
import { EmptyState } from '../../components/EmptyState';
import { FONT_SIZE } from '../../constants';

function ProfileRow({profile,selected,edit}:{profile:GenerationProfile;selected:boolean;edit:()=>void}) {
  const {colors}=useTheme();
  const apply=()=>{try { useGenerationProfiles.getState().apply(profile.id); Alert.alert('Profile applied','Sampling settings are updated. Reload your model if its context settings changed.'); } catch(e) { Alert.alert('Cannot apply profile',String((e as Error).message)); }};
  const remove=()=>Alert.alert('Delete profile?',profile.name,[{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>useGenerationProfiles.getState().remove(profile.id)}]);
  const values=profile.engine==='llama' ? `Temperature ${profile.values.temperature} · ${profile.values.maxTokensMode==='manual' ? profile.values.maxTokens : 'Auto'} reply tokens` : `Temperature ${profile.values.liteRTTemperature} · ${profile.values.liteRTMaxTokens} token budget`;
  return <View style={[styles.card,{borderColor:colors.border}]}>
    <Text style={[styles.title,{color:colors.text}]}>{profile.name}</Text>
    <Text style={[styles.note,{color:colors.textSecondary}]}>{values}{selected?'':' · Select its model to apply'}</Text>
    <View style={styles.row}>
      <Button title="Apply" size="small" disabled={!selected} onPress={apply} testID={`generation-profile-apply-${profile.id}`}/>
      <Button title="Edit" size="small" variant="outline" onPress={edit}/>
      <Button title="Delete" size="small" variant="ghost" onPress={remove}/>
    </View>
  </View>;
}
export function GenerationProfilesSection() {
  const {colors}=useTheme();
  const profiles=useGenerationProfiles(s=>s.profiles);
  const model=useAppStore(s=>s.downloadedModels.find(m=>m.id===s.activeModelId));
  const [name,setName]=useState('');
  const [editing,setEditing]=useState<string|null>(null);
  const [all,setAll]=useState(false);
  const current=profiles.find(p=>p.id===editing);
  const reset=()=>{setName('');setEditing(null);};
  const save=(kind:'rename'|'capture')=>{
    try {
      const store=useGenerationProfiles.getState();
      if(kind==='rename' && editing) store.rename(editing,name);
      else store.saveCurrent(name,editing ?? undefined);
      reset();
    } catch(e) { Alert.alert('Cannot save profile',String((e as Error).message)); }
  };
  const shown=all?profiles:profiles.filter(p=>p.modelId===model?.id && p.engine===model?.engine);
  return <View style={[styles.card,{borderColor:colors.border}]} testID="generation-profiles">
    <Text style={[styles.title,{color:colors.text}]}>Model profiles</Text>
    <Text style={[styles.note,{color:colors.textSecondary}]}>Save response settings per installed model. Applying a profile never changes hardware backends, safety settings, files or remote connections.</Text>
    <Text style={{color:colors.textMuted}}>{model?.name ?? 'Select a local text model first'}</Text>
    <TextInput value={name} onChangeText={setName} maxLength={60} placeholder="Profile name (e.g. Careful analysis)" placeholderTextColor={colors.textMuted} accessibilityLabel="Profile name" style={[styles.input,{color:colors.text,borderColor:colors.border}]} testID="generation-profile-name"/>
    <View style={styles.row}>
      {current && <Button title="Rename" size="small" variant="outline" disabled={!name.trim()} onPress={()=>save('rename')}/>}
      <Button title={current?'Replace with current settings':'Save current settings'} size="small" disabled={!model||!name.trim()||!!current&&current.modelId!==model?.id} onPress={()=>save('capture')} testID="generation-profile-save"/>
      {current && <Button title="Cancel" variant="ghost" size="small" onPress={reset}/>}
    </View>
    <Button title={all?'Show selected model only':'Show all saved profiles'} variant="ghost" size="small" onPress={()=>setAll(v=>!v)}/>
    {!shown.length && <EmptyState icon="sliders" title="No profiles saved here yet" body="Save the current generation settings as a profile to reuse them." />}
    {shown.map(p=><ProfileRow key={p.id} profile={p} selected={p.modelId===model?.id&&p.engine===model?.engine} edit={()=>{setEditing(p.id);setName(p.name);}}/>)}
  </View>;
}
const styles=StyleSheet.create({
  card:{padding:12,borderWidth:1,borderRadius:10,gap:9,marginVertical:6},
  row:{flexDirection:'row',gap:8,flexWrap:'wrap'},
  title:{fontSize: FONT_SIZE.bodyLarge,fontWeight:'400'},
  note:{fontSize: FONT_SIZE.compact,lineHeight:18},
  input:{borderWidth:1,borderRadius:8,padding:10,minHeight:48},
});

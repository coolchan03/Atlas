import React,{useState} from 'react';
import {NativeModules,StyleSheet,Text,TouchableOpacity,View} from 'react-native';
import {useTheme} from '../theme';
import {Button} from '../components/Button';
import type {VoiceReference} from './cloneStore';

export function CombineVoiceSamples({references,disabled,onCombine}:{references:VoiceReference[];disabled:boolean;onCombine:(ids:string[])=>void}){
  const {colors}=useTheme();
  const [open,setOpen]=useState(false);
  const [ids,setIds]=useState<string[]>([]);
  const originals=references.filter(r=>!r.sourceIds?.length);
  const selected=ids.filter(id=>originals.some(r=>r.id===id));
  if(originals.length<2||!NativeModules.AtlasTts?.combineVoiceReferences)return null;
  return <View style={[s.box,{borderColor:colors.border}]} testID="voice-combine-samples">
    <Button testID="voice-combine-toggle" title={open?'Hide multiple recordings':'Combine multiple recordings'} variant="outline" size="small" onPress={()=>setOpen(v=>!v)} disabled={disabled}/>
    {open&&<>
      <Text style={{color:colors.textSecondary}}>Select two to four recordings of the same speaker, with permission. Atlantis selects clean excerpts from every recording and combines them into a new reference of up to 12 seconds. This is a voice prompt, not additional model training. Original and combined copies can be deleted separately.</Text>
      {originals.map(ref=><TouchableOpacity key={ref.id} accessibilityRole="checkbox" accessibilityState={{checked:selected.includes(ref.id)}} disabled={disabled||selected.length>=4&&!selected.includes(ref.id)} style={[s.option,{borderColor:selected.includes(ref.id)?colors.primary:colors.border}]} testID={`voice-combine-${ref.id}`} onPress={()=>setIds(old=>old.includes(ref.id)?old.filter(id=>id!==ref.id):[...selected,ref.id])}>
        <Text style={{color:colors.text}}>{selected.includes(ref.id)?'Selected: ':''}{ref.name} ({ref.seconds.toFixed(1)}s)</Text>
      </TouchableOpacity>)}
      <Button title={`Combine ${selected.length} recordings`} disabled={disabled||selected.length<2} onPress={()=>onCombine(selected)} testID="voice-combine-create"/>
    </>}
  </View>;
}
const s=StyleSheet.create({box:{gap:8,borderWidth:1,borderRadius:8,padding:10},option:{borderWidth:1,borderRadius:8,padding:10}});

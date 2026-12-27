import React,{useState} from 'react';
import { StyleSheet,Text,TextInput,TouchableOpacity,View } from 'react-native';
import { Button } from '../components/Button';
import { useTheme } from '../theme';
import { extractionRecords,type ExtractRecord } from './extraction';
import type { ExtractionEdit } from './extractionReview';
import { FONT_SIZE } from '../constants';

type Props={rows:ExtractRecord[];source:string;busy:boolean;onChange:(edit:ExtractionEdit)=>void};
function CellEditor({row,field,source,busy,save,close}:{row:number;field:string;source:string;busy:boolean;save:(edit:ExtractionEdit)=>void;close:()=>void}) {
  const {colors}=useTheme();
  const [value,setValue]=useState('');
  const [quote,setQuote]=useState('');
  return <View style={[s.card,{borderColor:colors.border}]}>
    <Text style={{color:colors.text}}>Correct record {row}: {field}</Text>
    <Text selectable style={[s.source,{color:colors.textSecondary}]}>{source}</Text>
    <TextInput value={value} onChangeText={setValue} maxLength={120} placeholder="Exact value" placeholderTextColor={colors.textMuted} style={[s.input,{color:colors.text,borderColor:colors.border}]} testID="extract-edit-value"/>
    <TextInput value={quote} onChangeText={setQuote} maxLength={220} multiline placeholder="Exact source quote including this value" placeholderTextColor={colors.textMuted} style={[s.input,{color:colors.text,borderColor:colors.border}]} testID="extract-edit-quote"/>
    <View style={s.row}>
      <Button title="Save correction" size="small" disabled={busy||!value.trim()||!quote.trim()} onPress={()=>save({record:row,field,value,quote})} testID="extract-edit-save"/>
      <Button title="Cancel" size="small" variant="ghost" onPress={close}/>
    </View>
  </View>;
}
export function ExtractionReview({rows,source,busy,onChange}:Props) {
  const {colors}=useTheme();
  const [selected,setSelected]=useState<{record:number;field:string}|null>(null);
  const records=extractionRecords(source);
  return <View style={s.body} testID="extraction-evidence-review">
    <Text style={[s.source,{color:colors.textSecondary}]}>Check each value against its source record. Edit missing, conflicting or wrong fields; only an exact source-matched correction is retained. Omit a field to leave it blank in the export.</Text>
    {rows.map(row=><View key={row.record} style={[s.card,{borderColor:colors.border}]}>
      <Text style={{color:colors.text}}>Record {row.record}</Text>
      {row.cells.map(cell=><View key={cell.field} style={s.cell}>
        <Text style={{color:colors.text}}>{cell.field}: {cell.value||'—'}</Text>
        <Text selectable style={[s.source,{color:colors.textSecondary}]}>{cell.quote||cell.status}</Text>
        {!!cell.quote && <Text style={[s.source,{color:colors.textMuted}]}>{cell.status}</Text>}
        <View style={s.row}>
          <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={()=>setSelected({record:row.record,field:cell.field})} testID={`extract-edit-${row.record}-${cell.field}`}><Text style={{color:colors.primary}}>Correct</Text></TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={()=>onChange({record:row.record,field:cell.field,omit:true})} testID={`extract-omit-${row.record}-${cell.field}`}><Text style={{color:colors.textSecondary}}>Omit</Text></TouchableOpacity>
        </View>
        {selected?.record===row.record&&selected.field===cell.field && <CellEditor key={`${row.record}-${cell.field}`} row={row.record} field={cell.field} source={records[row.record-1]??''} busy={busy} save={onChange} close={()=>setSelected(null)}/>}
      </View>)}
    </View>)}
  </View>;
}
const s=StyleSheet.create({body:{gap:10},card:{borderWidth:1,borderRadius:8,padding:10,gap:10},cell:{gap:6,paddingVertical:5},row:{flexDirection:'row',flexWrap:'wrap',gap:16},source:{fontSize: FONT_SIZE.compact,lineHeight:18},input:{borderWidth:1,borderRadius:8,padding:8}});

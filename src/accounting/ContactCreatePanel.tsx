import React,{useState} from 'react';
import {StyleSheet,Text,TextInput,View} from 'react-native';
import {Button} from '../components/Button';
import {Select} from '../components/Select';
import {useTheme} from '../theme';
import type {LedgerBook} from './book';
import type {ContactCreation} from './bookContacts';

export type NewContactInput=Omit<ContactCreation,'id'|'create'>;
export function ContactCreatePanel({book,disabled,onCreate}:{book:LedgerBook;disabled:boolean;onCreate:(input:NewContactInput)=>Promise<void>}){
  const {colors}=useTheme();
  const [open,setOpen]=useState(false);
  const [kind,setKind]=useState<NewContactInput['kind']>('customer');
  const [code,setCode]=useState('');
  const [name,setName]=useState('');
  const [notes,setNotes]=useState('');
  const currencies=[...new Set(book.accounts.map(a=>a.commodity).filter(c=>/^CURRENCY:[A-Z]{3}$/.test(c)))].sort();
  const [chosen,setChosen]=useState('');
  const currency=currencies.includes(chosen)?chosen:currencies.length===1?currencies[0]:'';
  const duplicate=!!book.contacts?.some(c=>c.kind===kind&&c.code===code.trim());
  const style=[s.input,{borderColor:colors.border,color:colors.text}];
  return <View style={s.panel}>
    <Button title={open?'Hide new business contact':'Create customer or vendor'} variant="outline" disabled={disabled} onPress={()=>setOpen(v=>!v)}/>
    {open&&<>
      <Text style={{color:colors.textSecondary}}>Create a new active GnuCash business record. Address and shipping details start blank; tax inclusion follows book defaults, with no custom tax table or billing terms. This does not post any transactions.</Text>
      <Select label="Type" value={kind} options={[{id:'customer',label:'Customer'},{id:'vendor',label:'Vendor'}]} disabled={disabled} onChange={v=>setKind(v as NewContactInput['kind'])}/>
      <Select label="Currency" value={currency} options={[{id:'',label:'Choose currency'},...currencies.map(c=>({id:c,label:c.slice(9)}))]} disabled={disabled} onChange={setChosen}/>
      <TextInput style={style} value={code} onChangeText={setCode} editable={!disabled} placeholder="Unique business ID" placeholderTextColor={colors.textMuted} maxLength={2048}/>
      <TextInput style={style} value={name} onChangeText={setName} editable={!disabled} placeholder="Name" placeholderTextColor={colors.textMuted} maxLength={2048}/>
      <TextInput style={style} value={notes} onChangeText={setNotes} editable={!disabled} placeholder="Optional notes" placeholderTextColor={colors.textMuted} multiline maxLength={2048}/>
      {duplicate&&<Text style={{color:colors.error}}>This business ID is already used for a {kind}.</Text>}
      <Button title="Review and save new contact" disabled={disabled||duplicate||!currency||!code.trim()||!name.trim()} onPress={()=>{void onCreate({kind,code:code.trim(),currency,after:{name:name.trim(),notes:notes.trim(),active:true}});}} testID="gnucash-create-contact"/>
    </>}
  </View>;
}
const s=StyleSheet.create({panel:{gap:8,paddingVertical:8},input:{borderWidth:1,borderRadius:8,padding:8}});

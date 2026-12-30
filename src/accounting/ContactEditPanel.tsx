import React,{useState} from 'react';
import {StyleSheet,Switch,Text,TextInput,View} from 'react-native';
import {Button} from '../components/Button';
import {Select} from '../components/Select';
import {useTheme} from '../theme';
import {contactFields,applyContactCorrection,type ContactCorrection} from './bookContacts';
import type {LedgerBook} from './book';
import { ErrorState } from '../components/ErrorState';

interface Props {book:LedgerBook;disabled:boolean;otherChanges:number;onSave:(edit:ContactCorrection)=>Promise<void>}
export function ContactEditPanel({book,disabled,otherChanges,onSave}:Props){
  const {colors}=useTheme();
  const [open,setOpen]=useState(false);
  const [query,setQuery]=useState('');
  const [id,setId]=useState('');
  const [name,setName]=useState('');
  const [notes,setNotes]=useState('');
  const [active,setActive]=useState(true);
  const contacts=book.contacts??[];
  if(!contacts.length)return null;
  const current=contacts.find(c=>c.id===id);
  const filtered=contacts.filter(c=>[c.name,c.code,c.kind].join(' ').toLowerCase().includes(query.toLowerCase())).slice(0,100);
  if(current&&!filtered.includes(current))filtered.unshift(current);
  const locked=disabled||otherChanges>0;
  const edit:ContactCorrection|null=current?{id:current.id,kind:current.kind,before:contactFields(current),after:{name:name.trim(),notes:notes.trim(),active}}:null;
  let error='';
  if(edit)try{applyContactCorrection(book,edit);}catch(e){error=(e as Error).message;}
  const style=[styles.input,{color:colors.text,borderColor:colors.border}];
  const choose=(selectedId:string)=>{setId(selectedId);const c=contacts.find(row=>row.id===selectedId);setName(c?.name??'');setNotes(c?.notes??'');setActive(c?.active??true);};
  return <View style={styles.panel}>
    <Button title={open?'Hide customers and vendors':'Customers and vendors'} variant="outline" disabled={disabled} onPress={()=>setOpen(v=>!v)}/>
    {open&&<>
      <Text style={{color:colors.textSecondary}}>Edit the existing business object's name, notes or active status. Its ID, billing terms, tax settings, addresses, invoices and postings remain unchanged. Save other queued corrections first.</Text>
      <TextInput value={query} onChangeText={setQuery} editable={!locked} style={style} placeholder="Search name, type or ID" placeholderTextColor={colors.textMuted} maxLength={150}/>
      <Select label="Customer or vendor" value={id} disabled={locked} options={[{id:'',label:'Select existing record'},...filtered.map(c=>({id:c.id,label:c.name,hint:[c.kind,c.code,c.active?'Active':'Inactive'].join(' · ')}))]} onChange={choose}/>
      {current&&<>
        <Text style={{color:colors.textSecondary}}>Business ID: {current.code}</Text>
        <TextInput value={name} onChangeText={setName} editable={!locked} style={style} accessibilityLabel="Business name" maxLength={2048}/>
        <TextInput value={notes} onChangeText={setNotes} editable={!locked} style={style} accessibilityLabel="Business notes" multiline maxLength={2048}/>
        <View style={styles.row}><Text style={{color:colors.text}}>Active</Text><Switch accessibilityLabel="Contact is active" value={active} onValueChange={setActive} disabled={locked}/></View>
        {!!error && <ErrorState message={String(error)} />}
        <Button title="Review and save contact copy" disabled={locked||!!error||!edit} onPress={()=>{if(edit)onSave(edit);}} testID="gnucash-contact-save"/>
      </>}
    </>}
  </View>;
}
const styles=StyleSheet.create({panel:{gap:8,paddingVertical:8},input:{borderWidth:1,borderRadius:8,padding:8},row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}});

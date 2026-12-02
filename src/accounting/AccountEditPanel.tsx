import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '../components/Button';
import { Select } from '../components/Select';
import { useTheme } from '../theme';
import { accountPath, type LedgerBook } from './book';
import { compatibleParents, editableAccountTypes, type AccountChange, type AccountInput } from './bookAccountPlan';

interface Props { book: LedgerBook; original: LedgerBook; disabled: boolean; onCreate: (input: AccountInput) => Promise<boolean>; onRename: (change: Extract<AccountChange,{kind:'rename'}>) => boolean }
export function AccountEditPanel({book,original,disabled,onCreate,onRename}:Props) {
  const {colors}=useTheme();
  const [mode,setMode]=useState<'closed'|'create'|'rename'>('closed');
  const [name,setName]=useState('');
  const [type,setType]=useState('EXPENSE');
  const [currency,setCurrency]=useState('');
  const [parent,setParent]=useState(book.rootId);
  const [selected,setSelected]=useState('');
  const byId=new Map(book.accounts.map(a=>[a.id,a]));
  const currencies=[...new Set(original.accounts.map(a=>a.commodity).filter(c=>/^CURRENCY:[A-Z]{3}$/.test(c)))].sort();
  const existing=original.accounts.find(a=>a.id===selected);
  const style=[styles.input,{color:colors.text,borderColor:colors.border}];
  const chooseMode=(next:typeof mode)=>{setMode(next);setName('');setSelected('');};
  const queue=async()=>{
    const ok=mode==='create'?await onCreate({name:name.trim(),type,commodity:currency,parentId:parent}):!!existing&&onRename({kind:'rename',id:existing.id,name:name.trim(),before:existing.name});
    if(ok){setName('');setSelected('');}
  };
  return <View style={styles.panel}>
    <Button title={mode==='closed'?'Create or rename ledger accounts':'Hide account editor'} variant="outline" disabled={disabled} onPress={()=>chooseMode(mode==='closed'?'create':'closed')} testID="gnucash-account-editor" />
    {mode!=='closed'&&<>
      <Text style={{color:colors.textSecondary}}>New accounts use an existing book currency. Renaming preserves the account identifier and all postings. Account type, currency and parent of existing accounts are not changed.</Text>
      <Select label="Account action" value={mode} disabled={disabled} options={[{id:'create',label:'Create account'},{id:'rename',label:'Rename account'}]} onChange={id=>chooseMode(id as 'create'|'rename')} />
      {mode==='create'?<>
        <Select label="Account type" value={type} disabled={disabled} options={editableAccountTypes.map(id=>({id,label:id}))} onChange={id=>{setType(id);setParent(book.rootId);}} />
        <Select label="Account currency" value={currency} disabled={disabled} options={[{id:'',label:'Choose currency'},...currencies.map(id=>({id,label:id.replace('CURRENCY:','')}))]} onChange={id=>{setCurrency(id);setParent(book.rootId);}} />
        <Select label="Parent account" value={parent} disabled={disabled||!currency} options={compatibleParents(book,type,currency).map(a=>({id:a.id,label:a.id===book.rootId?'Root (top-level account)':accountPath(a,byId),hint:a.type}))} onChange={setParent}/>
      </>:<Select label="Existing account" value={selected} disabled={disabled} options={[{id:'',label:'Select account'},...original.accounts.filter(a=>editableAccountTypes.includes(a.type)).map(a=>({id:a.id,label:accountPath(a,byId),hint:a.type}))]} onChange={id=>{setSelected(id);setName(original.accounts.find(a=>a.id===id)?.name??'');}} />}
      <TextInput value={name} onChangeText={setName} style={style} editable={!disabled} maxLength={150} accessibilityLabel="Account name" placeholder="Account name" placeholderTextColor={colors.textMuted}/>
      <Button title="Queue reviewed account change" disabled={disabled||!name.trim()||(mode==='create'?!currency||!parent:!selected)} onPress={()=>{ queue(); }} testID="gnucash-account-queue" />
    </>}
  </View>;
}
const styles=StyleSheet.create({panel:{gap:8,paddingVertical:8},input:{borderWidth:1,borderRadius:8,padding:8}});

import React,{useMemo,useState} from 'react';
import {StyleSheet,Switch,Text,TextInput,View} from 'react-native';
import {Button} from '../components/Button';
import {Select} from '../components/Select';
import {useTheme} from '../theme';
import {accountPath,type LedgerBook} from './book';
import {display,rational} from './rational';
import {evaluateReconciliation,MAX_RECONCILE_SPLITS,reconciliationAccounts,reconciliationRows,statementAmount,type StatementReconciliation} from './bookReconciliation';
import { ErrorState } from '../components/ErrorState';

const PAGE=40;
function localDate():string {
  const d=new Date();
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
}
function rowsFor(book:LedgerBook,accountId:string,date:string){
  if(!accountId)return {data:null,error:''};
  try{return {data:reconciliationRows(book,accountId,date),error:''};}
  catch(e){return {data:null,error:(e as Error).message};}
}
function review(book:LedgerBook,plan:StatementReconciliation|null){
  if(!plan)return null;
  try{return {result:evaluateReconciliation(book,plan),error:''};}
  catch(e){return {result:null,error:(e as Error).message};}
}
function draft(input:Omit<StatementReconciliation,'opening'|'ending'>&{opening:string;ending:string}):StatementReconciliation|null {
  try{return {...input,opening:statementAmount(input.opening),ending:statementAmount(input.ending)};}catch{return null;}
}
interface Props {book:LedgerBook;disabled:boolean;otherChanges:number;onSave:(plan:StatementReconciliation)=>Promise<void>}
export function ReconciliationPanel({book,disabled,otherChanges,onSave}:Props){
  const {colors}=useTheme();
  const [open,setOpen]=useState(false);
  const [accountId,setAccountId]=useState('');
  const [date,setDate]=useState(localDate);
  const [opening,setOpening]=useState('');
  const [ending,setEnding]=useState('');
  const [selected,setSelected]=useState<string[]>([]);
  const [search,setSearch]=useState('');
  const [page,setPage]=useState(0);
  const locked=disabled||otherChanges>0;
  const accounts=useMemo(()=>{
    const byId=new Map(book.accounts.map(a=>[a.id,a]));
    return reconciliationAccounts(book).map(a=>({id:a.id,label:accountPath(a,byId),hint:a.commodity}));
  },[book]);
  const {data,error}=useMemo(()=>rowsFor(book,accountId,date),[book,accountId,date]);
  const plan=useMemo(()=>draft({accountId,date,opening,ending,selected}),[accountId,date,opening,ending,selected]);
  const assessment=useMemo(()=>review(book,plan),[book,plan]);
  const needle=search.trim().toLowerCase();
  const matches=useMemo(()=>(data?.candidates??[]).filter(({transaction,split})=>[transaction.date,transaction.description,split.memo,display(rational(split.quantity))].join(' ').toLowerCase().includes(needle)),[data,needle]);
  const picked=useMemo(()=>new Set(selected),[selected]);
  const reset=()=>{setSelected([]);setOpening('');setEnding('');setSearch('');setPage(0);};
  const toggle=(id:string,value:boolean)=>setSelected(old=>value?(old.length<MAX_RECONCILE_SPLITS&&!old.includes(id)?[...old,id]:old):old.filter(v=>v!==id));
  const style=[styles.input,{borderColor:colors.border,color:colors.text}];
  const result=assessment?.result;
  return <View style={styles.panel}>
    <Button title={open?'Hide statement reconciliation':'Reconcile a bank or credit account'} variant="outline" disabled={disabled} onPress={()=>setOpen(v=>!v)} testID="gnucash-reconcile-open"/>
    {open&&<>
      <Text style={{color:colors.textSecondary}}>Enter the actual statement balances (debits positive, credits negative). Select only postings appearing on the statement. Opening includes previously reconciled postings. No balancing transaction is created. Save other edits first; this operation reconciles one account only.</Text>
      {otherChanges>0&&<Text style={{color:colors.error}}>Export or remove the other queued changes before reconciling.</Text>}
      <Select label="Statement account" value={accountId} disabled={locked} options={[{id:'',label:'Select account'},...accounts]} onChange={id=>{setAccountId(id);reset();}}/>
      <TextInput value={date} onChangeText={value=>{setDate(value);reset();}} editable={!locked} maxLength={10} style={style} accessibilityLabel="Statement closing date" placeholder="YYYY-MM-DD" placeholderTextColor={colors.textMuted}/>
      {!!error && <ErrorState message={String(error)} />}
      {data&&<>
        <Text style={{color:colors.text}}>Previously reconciled balance: {display(data.opening)} {data.account.commodity.replace('CURRENCY:','')}</Text>
        <TextInput value={opening} onChangeText={setOpening} editable={!locked} maxLength={32} style={style} accessibilityLabel="Opening statement balance" placeholder="Statement opening balance" placeholderTextColor={colors.textMuted}/>
        <TextInput value={ending} onChangeText={setEnding} editable={!locked} maxLength={32} style={style} accessibilityLabel="Ending statement balance" placeholder="Statement ending balance" placeholderTextColor={colors.textMuted}/>
        <TextInput value={search} onChangeText={v=>{setSearch(v);setPage(0);}} editable={!locked} maxLength={120} style={style} accessibilityLabel="Find statement posting" placeholder="Search date, amount or description" placeholderTextColor={colors.textMuted}/>
        <Text style={{color:colors.textSecondary}}>{selected.length} selected · {matches.length} matching of {data.candidates.length} outstanding postings through the statement date</Text>
        <Button title="Deselect all postings" variant="outline" size="small" disabled={locked||!selected.length} onPress={()=>setSelected([])}/>
        {matches.slice(page*PAGE,(page+1)*PAGE).map(({transaction:t,split:s})=><View key={s.id} style={[styles.row,{borderColor:colors.border}]}>
          <View style={styles.detail}>
            <Text style={{color:colors.text}}>{t.date} · {t.description||'(No description)'} · {display(rational(s.quantity))}</Text>
            <Text style={{color:colors.textSecondary}}>{s.reconciled==='c'?'Cleared':'Uncleared'} {s.memo}</Text>
          </View>
          <Switch value={picked.has(s.id)} disabled={locked||(!picked.has(s.id)&&selected.length>=MAX_RECONCILE_SPLITS)} onValueChange={v=>toggle(s.id,v)} accessibilityLabel={['Match posting',t.date,t.description,display(rational(s.quantity))].join(' ')}/>
        </View>)}
        <View style={styles.nav}>
          <Button title="Previous" variant="outline" size="small" disabled={locked||page===0} onPress={()=>setPage(v=>v-1)}/>
          <Button title="Next" variant="outline" size="small" disabled={locked||(page+1)*PAGE>=matches.length} onPress={()=>setPage(v=>v+1)}/>
        </View>
        {!!assessment?.error&&<Text style={{color:colors.error}}>{assessment.error}</Text>}
        {result&&<>
          <Text style={{color:result.openingMatches?colors.text:colors.error}}>Opening balance {result.openingMatches?'matches':'does not match'} the statement.</Text>
          <Text style={{color:colors.text}}>Selected activity: {display(result.activity)} · reconciled ending: {display(result.ending)}</Text>
          <Text style={{color:result.matched?colors.text:colors.error}}>Difference: {display(result.difference)} {result.matched?'(balanced)':''}</Text>
        </>}
        <Button title="Confirm and save reconciled copy" testID="gnucash-reconcile-save" disabled={locked||!plan||!result?.matched} onPress={()=>{if(plan&&result?.matched)onSave(plan);}}/>
      </>}
    </>}
  </View>;
}
const styles=StyleSheet.create({panel:{gap:8,paddingVertical:8},input:{borderWidth:1,borderRadius:8,padding:8},row:{flexDirection:'row',alignItems:'center',borderTopWidth:1,paddingVertical:6,gap:8},detail:{flex:1,gap:3},nav:{flexDirection:'row',gap:8}});

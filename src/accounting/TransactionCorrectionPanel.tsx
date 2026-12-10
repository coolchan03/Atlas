import { logIgnored } from '../utils/logIgnored';
import React, { useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '../components/Button';
import { useTheme } from '../theme';
import { accountPath, type BookTransaction, type LedgerBook } from './book';
import { canCorrectFinancials, type BookEdit } from './bookEditPlan';
import { decimalJournalAmount } from './bookJournalPlan';
import { add, display, isZero, negate, rational, zero } from './rational';

interface Props { book: LedgerBook; transaction: BookTransaction; disabled:boolean; onQueue:(edits:BookEdit[])=>boolean }
/** Review a whole transaction together; never queue an independently unbalanced split. */
export function TransactionCorrectionPanel({book,transaction:tx,disabled,onQueue}:Props) {
  const {colors}=useTheme();
  const [open,setOpen]=useState(false);
  const [date,setDate]=useState(tx.date);
  const [amounts,setAmounts]=useState(()=>Object.fromEntries(tx.splits.map(s=>[s.id,display(rational(s.value))])));
  const byId=new Map(book.accounts.map(a=>[a.id,a]));
  const eligible=canCorrectFinancials(book,tx)&&tx.splits.length<=100;
  const style=[styles.input,{color:colors.text,borderColor:colors.border}];
  const proposal=()=>{
    const edits:BookEdit[]=[];let total=zero();
    if(date!==tx.date)edits.push({kind:'date',transactionId:tx.id,splitId:'',before:tx.date,after:date});
    for(const split of tx.splits){
      const input=amounts[split.id]??'';
      const after=input===display(rational(split.value))?split.value:decimalJournalAmount(input);
      total=add(total,rational(after));
      if(!isZero(add(rational(after),negate(rational(split.value)))))edits.push({kind:'amount',transactionId:tx.id,splitId:split.id,before:split.value,after});
    }
    return {edits,total};
  };
  let preview:ReturnType<typeof proposal>|null=null;
  try{preview=proposal();}catch (skippedError) { /* An incomplete amount is not a valid proposal. */ logIgnored('TransactionCorrectionPanel.tsx line 32')(skippedError); }
  const queue=()=>{
    try{
      const {edits,total}=proposal();
      if(!edits.length||!isZero(total))throw new Error('Review a changed date or an exactly balanced set of amounts.');
      if(onQueue(edits))setOpen(false);
    }catch(e){Alert.alert('Transaction correction',e instanceof Error?e.message:'Invalid correction.');}
  };
  if(!eligible)return <Text style={{color:colors.textSecondary}}>Date and amount editing requires a fully unreconciled, ordinary same-currency transaction with at most 100 splits.</Text>;
  return <View style={styles.panel}>
    <Button title={open?'Hide date and amount editor':'Correct posting date and amounts'} variant="outline" disabled={disabled} onPress={()=>setOpen(v=>!v)} testID="gnucash-financial-editor" />
    {open&&<>
      <Text style={{color:colors.textSecondary}}>Enter the complete revised set of signed amounts. Positive is debit; negative is credit. All splits must balance exactly. Existing business, lot and extra metadata can make a correction ineligible at export.</Text>
      <TextInput value={date} onChangeText={setDate} editable={!disabled} style={style} maxLength={10} accessibilityLabel="Corrected posting date" placeholder="YYYY-MM-DD" placeholderTextColor={colors.textMuted} />
      {tx.splits.map(s=><View key={s.id} style={styles.panel}>
        <Text style={{color:colors.text}}>{byId.has(s.accountId)?accountPath(byId.get(s.accountId)!,byId):s.accountId} · original {display(rational(s.value))}</Text>
        <TextInput value={amounts[s.id]} onChangeText={v=>setAmounts(old=>({...old,[s.id]:v}))} editable={!disabled} style={style} maxLength={32} accessibilityLabel={`Revised amount for ${byId.get(s.accountId)?.name??s.accountId}`} />
      </View>)}
      <Text style={{color:preview&&isZero(preview.total)?colors.text:colors.error}}>Debit less credit: {preview?display(preview.total):'Enter valid amounts'}</Text>
      <Button title="Queue balanced transaction correction" disabled={disabled||!preview?.edits.length||!isZero(preview.total)} onPress={queue} testID="gnucash-financial-queue" />
    </>}
  </View>;
}
const styles=StyleSheet.create({panel:{gap:6,paddingVertical:5},input:{borderWidth:1,borderRadius:8,padding:8}});

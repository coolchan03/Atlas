import React,{useEffect,useRef,useState} from 'react';
import {StyleSheet,Text,TextInput,View} from 'react-native';
import {Button} from '../components/Button';
import {useTheme} from '../theme';
import {askShaped} from '../study/engine';
import {currentStepBudget} from '../workflows/stepPrompt';
import {accountPath,type LedgerBook} from './book';
import {BOOK_AI_SYSTEM,createBookAIContext,parseBookAIProposal,type BookAIProposal} from './bookAIProposal';
import type {BookEdit} from './bookEditPlan';
import type {JournalInput} from './bookJournalPlan';
import { ErrorState } from '../components/ErrorState';

interface Props{
  book:LedgerBook; transactionId:string; disabled:boolean;
  runWork:(task:()=>Promise<void>)=>Promise<void>;
  onQueueEdits:(edits:BookEdit[])=>boolean;
  onQueueJournal:(input:JournalInput)=>Promise<boolean>;
}
export function BookAIProposalPanel({book,transactionId,disabled,runWork,onQueueEdits,onQueueJournal}:Props){
  const {colors}=useTheme();
  const [open,setOpen]=useState(false);
  const [request,setRequest]=useState('');
  const [query,setQuery]=useState('');
  const [proposal,setProposal]=useState<BookAIProposal|null>(null);
  const [error,setError]=useState('');
  const [truncated,setTruncated]=useState(false);
  const [working,setWorking]=useState(false);
  const [notice,setNotice]=useState('');
  const active=useRef({nonce:0}).current;
  useEffect(()=>{setProposal(null);setError('');setNotice('');setWorking(false);active.nonce++;return()=>{active.nonce++;};},[book,transactionId,active]);
  const clear=()=>{setProposal(null);setError('');setNotice('');};
  const generate=()=>runWork(async()=>{
    if(!request.trim())return;
    const nonce=++active.nonce;
    clear();setWorking(true);
    try{
      const ctx=createBookAIContext(book,{transactionId,query,budget:currentStepBudget()-BOOK_AI_SYSTEM.length-request.length-800});
      const user=['Request:',request.trim(),'Book evidence:',ctx.evidence].join('\n');
      const raw=await askShaped(BOOK_AI_SYSTEM,user,{label:'Draft local bookkeeping changes',maxTokens:1200});
      if(nonce!==active.nonce)return;
      setProposal(parseBookAIProposal(raw,ctx));setTruncated(ctx.truncated);
    }catch(e){if(nonce===active.nonce)setError(e instanceof Error?e.message:'The local model did not return a valid proposal.');}
    finally{if(nonce===active.nonce)setWorking(false);}
  });
  const queue=async()=>{
    if(!proposal||proposal.kind==='none'||disabled)return;
    const accepted=proposal.kind==='corrections'?onQueueEdits(proposal.edits):await onQueueJournal(proposal.input);
    if(accepted){setProposal(null);setNotice('Proposal added to the ordinary review queue. Nothing has been written to the book.');}
  };
  const byId=new Map(book.accounts.map(a=>[a.id,a]));
  const accountName=(id:string)=>byId.has(id)?accountPath(byId.get(id)!,byId):id;
  const style=[styles.input,{borderColor:colors.border,color:colors.text}];
  const renderProposal=()=>{
    if(!proposal)return null;
    return <View style={[styles.review,{borderColor:colors.border}]}>
      <Text style={{color:colors.text}}>AI draft — not applied</Text>
      <Text selectable style={{color:colors.textSecondary}}>{proposal.reason}</Text>
      {truncated&&<Text style={{color:colors.textSecondary}}>The local model received a bounded account excerpt, not the whole book.</Text>}
      {proposal.kind==='corrections'&&proposal.edits.map(e=><View key={[e.kind,e.splitId].join(':')} style={styles.panel}>
        <Text style={{color:colors.text}}>{e.kind} correction</Text>
        <Text selectable style={{color:colors.textSecondary}}>Before: {e.kind==='account'?accountName(e.before):e.before||'(empty)'}</Text>
        <Text selectable style={{color:colors.textSecondary}}>After: {e.kind==='account'?accountName(e.after):e.after||'(empty)'}</Text>
      </View>)}
      {proposal.kind==='journal'&&<>
        <Text style={{color:colors.text}}>{proposal.input.date} · {proposal.input.description} · {proposal.input.currency}</Text>
        {proposal.input.splits.map((s,i)=><Text key={i} selectable style={{color:colors.textSecondary}}>{accountName(s.accountId)} · {s.amount} {s.memo}</Text>)}
      </>}
      {proposal.kind!=='none'&&<Button title="Queue this reviewed proposal" disabled={disabled} onPress={()=>{queue();}} testID="gnucash-ai-approve"/>}
      <Button title="Discard AI draft" variant="outline" disabled={disabled} onPress={clear}/>
    </View>;
  };
  return <View style={styles.panel}>
    <Button title={open?'Hide local bookkeeping assistant':'Ask AI to propose book changes'} variant="outline" disabled={disabled} onPress={()=>setOpen(v=>!v)} testID="gnucash-ai-open"/>
    {open&&<>
      <Text style={{color:colors.textSecondary}}>Use the phone's local model to suggest a description, memo, reclassification, or balanced new journal. Supply the facts, dates and amounts. Choose a transaction above for corrections; leave it unselected to draft a new journal. Atlantis will not write the file without review and Save As.</Text>
      <TextInput value={query} onChangeText={v=>{setQuery(v);clear();}} editable={!disabled} maxLength={100} style={style} accessibilityLabel="AI account filter" placeholder="Optional account-name filter" placeholderTextColor={colors.textMuted}/>
      <TextInput value={request} onChangeText={v=>{setRequest(v);clear();}} editable={!disabled} maxLength={2000} multiline style={style} accessibilityLabel="Bookkeeping request" placeholder="Describe the correction or journal entry" placeholderTextColor={colors.textMuted}/>
      <Button title={working?'Generating local draft…':'Generate local proposal'} disabled={disabled||working||!request.trim()} onPress={()=>{generate();}} testID="gnucash-ai-generate"/>
      {!!error && <ErrorState message={String(error)} />}
      {!!notice&&<Text style={{color:colors.textSecondary}}>{notice}</Text>}
      {renderProposal()}
    </>}
  </View>;
}
const styles=StyleSheet.create({panel:{gap:8,paddingVertical:6},input:{borderWidth:1,borderRadius:8,padding:8},review:{borderWidth:1,borderRadius:8,padding:8,gap:8}});

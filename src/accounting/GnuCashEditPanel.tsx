import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '../components/Button';
import { Select } from '../components/Select';
import { useTheme } from '../theme';
import { accountPath } from './book';
import { canMarkCleared, eligibleMoveAccounts, type BookEdit, type BookEditKind } from './bookEditPlan';
import { createJournalDraft, previewBookChanges, type JournalDraft, type JournalInput } from './bookJournalPlan';
import { JournalEntryPanel } from './JournalEntryPanel';
import { BusinessPanel } from './BusinessPanel';
import { ReconciliationPanel } from './ReconciliationPanel';
import { ContactEditPanel } from './ContactEditPanel';
import { ContactCreatePanel,type NewContactInput } from './ContactCreatePanel';
import type { ContactCorrection } from './bookContacts';
import { BookAIProposalPanel } from './BookAIProposalPanel';
import type { StatementReconciliation } from './bookReconciliation';
import type { BookChangePlan } from './bookJournalPlan';
import { AccountEditPanel } from './AccountEditPanel';
import { TransactionCorrectionPanel } from './TransactionCorrectionPanel';
import { applyAccountChanges, type AccountChange, type AccountInput } from './bookAccountPlan';
import { display, rational } from './rational';
import { allocateJournalIds, journalCreationAvailable, bookCopyEditorAvailable, chooseBookEditSession, discardBookEditSession, saveEditedBookCopy, type BookEditSession, type SavedBookCopy } from './bookCopyEditor';

const kinds = [{ id: 'description', label: 'Transaction description' }, { id: 'memo', label: 'Split memo' }, { id: 'account', label: 'Reclassify unreconciled split' }, {id:'cleared',label:'Mark posting cleared / uncleared'}];
type SimpleEditKind = Exclude<BookEditKind,'amount'|'date'>;
const editLabel=(kind:BookEditKind)=>kinds.find(k=>k.id===kind)?.label??(kind==='date'?'Posting date':'Posting amount');
function confirmReconciliation(plan:StatementReconciliation):Promise<boolean>{
  return new Promise(resolve=>Alert.alert('Save reconciled copy?', [String(plan.selected.length),' postings will be marked reconciled for ',plan.date,'. Existing reconciled postings and the original file remain unchanged.'].join(''),[
    {text:'Cancel',style:'cancel',onPress:()=>resolve(false)},
    {text:'Save copy',onPress:()=>resolve(true)}
  ],{cancelable:true,onDismiss:()=>resolve(false)}));
}
function confirmSave(count: number, journals: number, accounts: number): Promise<boolean> {
  return new Promise(resolve => Alert.alert('Save a separate edited book?', `${count} reviewed posting correction(s), ${journals} new journal(s), and ${accounts} account change(s) will be applied to a new copy. The selected original is never opened for writing.`, [
    { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
    { text: 'Save copy', onPress: () => resolve(true) },
  ], { cancelable: true, onDismiss: () => resolve(false) }));
}
function confirmUseSavedCopy(name:string):Promise<boolean>{
  return new Promise(resolve=>Alert.alert('Edited copy saved',`${name}\nThe original file is unchanged. Use the saved copy for Atlantis company reports? For future edits, select the newly exported file.`,[
    {text:'Keep current reports',onPress:()=>resolve(false),style:'cancel'},
    {text:'Use saved copy',onPress:()=>resolve(true)}
  ],{cancelable:true,onDismiss:()=>resolve(false)}));
}
export function GnuCashEditPanel({ companyId, rootId, disabled, onBusy, onUseSavedCopy }: { companyId: string; rootId: string; disabled: boolean; onBusy: (busy: boolean) => void; onUseSavedCopy:(copy:SavedBookCopy)=>Promise<void> }) {
  const { colors } = useTheme();
  const [session, setSession] = useState<BookEditSession | null>(null);
  const [query, setQuery] = useState('');
  const [txId, setTxId] = useState('');
  const [kind, setKind] = useState<SimpleEditKind>('description');
  const [splitId, setSplitId] = useState('');
  const [value, setValue] = useState('');
  const [edits, setEdits] = useState<BookEdit[]>([]);
  const [journals, setJournals] = useState<JournalDraft[]>([]);
  const [accountChanges,setAccountChanges]=useState<AccountChange[]>([]);
  const count=edits.length+journals.length+accountChanges.length;
  const queueDisabled=disabled||count>=100;
  const canCreate=journalCreationAvailable();
  const mounted = useRef(true), active = useRef<BookEditSession | null>(null), running = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // If Save As is still running, retain its source until the provider returns.
      if (!running.current) { const old = active.current; active.current = null; if (old) void discardBookEditSession(old).catch(() => undefined); }
    };
  }, []);
  const reset = () => { setQuery(''); setTxId(''); setKind('description'); setSplitId(''); setValue(''); setEdits([]); setJournals([]); setAccountChanges([]); };
  const work = async (fn: () => Promise<void>) => {
    if (disabled || running.current) return;
    running.current = true; onBusy(true);
    try { await fn(); }
    catch (e) { if (mounted.current) Alert.alert('Protected GnuCash editing', e instanceof Error ? e.message : 'The operation could not be completed.'); }
    finally {
      running.current = false;
      if (!mounted.current) { const old = active.current; active.current = null; if (old) await discardBookEditSession(old).catch(() => undefined); }
      onBusy(false);
    }
  };
  const open = () => work(async () => {
    const next = await chooseBookEditSession(rootId);
    if (!next) return;
    if (!mounted.current) { await discardBookEditSession(next).catch(() => undefined); return; }
    active.current = next; setSession(next); reset();
  });
  const close = async () => {
    const old = active.current;
    if (old) await discardBookEditSession(old);
    active.current = null;
    if (mounted.current) { setSession(null); reset(); }
  };
  const original=session?.book;
  const book=useMemo(()=>original?applyAccountChanges(original,accountChanges):undefined,[original,accountChanges]);
  if (!bookCopyEditorAvailable()) return null;
  const byId = new Map(book?.accounts.map(a => [a.id, a]) ?? []);
  const accountName = (id: string) => { const a = byId.get(id); return a ? accountPath(a, byId) : id; };
  const tx = book?.transactions.find(t => t.id === txId);
  const split = tx?.splits.find(s => s.id === splitId);
  const before = kind === 'description' ? tx?.description : kind === 'memo' ? split?.memo : kind==='cleared' ? split?.reconciled : split?.accountId;
  const eligible = book && tx && split && kind === 'account' ? eligibleMoveAccounts(book, tx, split) : [];
  const needle = query.trim().toLowerCase();
  const matches = (book?.transactions ?? []).filter(t => !needle || `${t.date} ${t.description} ${t.id}`.toLowerCase().includes(needle));
  const visible = matches.slice(0, 60);
  if (tx && !visible.some(t => t.id === tx.id)) visible.unshift(tx);
  const validate=(nextEdits:BookEdit[],nextJournals:JournalDraft[],nextAccounts:AccountChange[])=>{
    if(!original)return false;
    try{
      if(nextEdits.length+nextJournals.length+nextAccounts.length)previewBookChanges(original,{edits:nextEdits,journals:nextJournals,accounts:nextAccounts});
      return true;
    }catch(e){Alert.alert('Change rejected',e instanceof Error?e.message:'Invalid change.');return false;}
  };
  const queueEdits=(drafts:BookEdit[])=>{
    const next=[...edits,...drafts];
    if(!validate(next,journals,accountChanges))return false;
    setEdits(next);return true;
  };
  const queueAccount=(draft:AccountChange)=>{
    const next=[...accountChanges,draft];
    if(!validate(edits,journals,next))return false;
    setAccountChanges(next);return true;
  };
  const createAccount=async(input:AccountInput)=>{
    let queued=false;
    await work(async()=>{
      if(!session||count>=100)return;
      const [id]=await allocateJournalIds(1);
      if(mounted.current&&active.current===session)queued=queueAccount({kind:'create',id,...input});
    });
    return queued;
  };
  const removeAccount=(id:string)=>{
    const next=accountChanges.filter(a=>a.id!==id);
    if(validate(edits,journals,next))setAccountChanges(next);
  };
  const removeEdit=(e:BookEdit,i:number)=>{
    const next=edits.filter((item,j)=>e.kind==='date'||e.kind==='amount' ? item.transactionId!==e.transactionId||!['date','amount'].includes(item.kind) : i!==j);
    if(validate(next,journals,accountChanges))setEdits(next);
  };
  const queue = () => {
    if (!book || !tx || before === undefined) return;
    const edit: BookEdit = { kind, transactionId: tx.id, splitId: kind === 'description' ? '' : split!.id, before, after: kind === 'account' ? value : value.trim() };
    if(queueEdits([edit]))setValue('');
  };
  const queueJournal = async (input: JournalInput): Promise<boolean> => {
    let queued = false;
    await work(async () => {
      if (!original || !session || count >= 100) return;
      const draft = createJournalDraft(input, await allocateJournalIds(input.splits.length + 1));
      if (!mounted.current || active.current !== session) return;
      previewBookChanges(original, { edits, journals: [...journals, draft], accounts:accountChanges });
      setJournals([...journals, draft]); queued = true;
    });
    return queued;
  };
  const queueMany=async(inputs:JournalInput[]):Promise<boolean>=>{
    let queued=false;
    await work(async()=>{
      if(!original||!session||!inputs.length||count+inputs.length>100)throw new Error('The complete series must fit in the 100-change review queue.');
      const drafts:JournalDraft[]=[];
      for(const input of inputs){
        if(!mounted.current||active.current!==session)return;
        drafts.push(createJournalDraft(input,await allocateJournalIds(input.splits.length+1)));
      }
      if(!mounted.current||active.current!==session)return;
      const next=[...journals,...drafts];
      previewBookChanges(original,{edits,journals:next,accounts:accountChanges});
      setJournals(next);queued=true;
    });
    return queued;
  };
  const exportPlan = async (plan:BookChangePlan) => {
    if(!session)return;
    const saved = await saveEditedBookCopy(session, plan);
    if (!saved) return;
    // A confirmed export is never installed without a separate user decision.
    await close();
    if(!mounted.current||!await confirmUseSavedCopy(saved.name)||!mounted.current)return;
    try{await onUseSavedCopy(saved);}
    catch(e){Alert.alert('Copy saved; reports unchanged',e instanceof Error?e.message:'Reimport the saved file to update the reports.');}
  };
  const save = () => work(async () => {
    if (!session || !count || !await confirmSave(edits.length, journals.length,accountChanges.length)) return;
    await exportPlan({edits,journals,accounts:accountChanges});
  });
  const saveReconciliation=(plan:StatementReconciliation)=>work(async()=>{
    if(!session||count||!await confirmReconciliation(plan))return;
    await exportPlan({edits:[],journals:[],reconciliation:plan});
  });
  const saveContact=(contact:ContactCorrection)=>work(async()=>{
    if(!session||count)return;
    const accepted=await new Promise<boolean>(resolve=>Alert.alert('Save customer or vendor change?',`Change ${contact.before.name} to ${contact.after.name}. The original file and all linked postings remain unchanged.`,[
      {text:'Cancel',style:'cancel',onPress:()=>resolve(false)},{text:'Save copy',onPress:()=>resolve(true)}
    ],{cancelable:true,onDismiss:()=>resolve(false)}));
    if(accepted)await exportPlan({edits:[],journals:[],contact});
  });
  const createContact=(input:NewContactInput)=>work(async()=>{
    if(!session||count)return;
    const [id]=await allocateJournalIds(1);
    const plan:BookChangePlan={edits:[],journals:[],contact:{...input,id,create:true}};
    previewBookChanges(session.book,plan);
    const accepted=await new Promise<boolean>(resolve=>Alert.alert('Create a business record?',`Create ${input.kind} ${input.code}: ${input.after.name} in ${input.currency.slice(9)}. No postings will change.`,[{text:'Cancel',style:'cancel',onPress:()=>resolve(false)},{text:'Save copy',onPress:()=>resolve(true)}],{cancelable:true,onDismiss:()=>resolve(false)}));
    if(accepted&&mounted.current&&active.current===session)await exportPlan(plan);
  });
  const inputStyle = [styles.input, { color: colors.text, borderColor: colors.border }];
  const renderTransaction = () => {
    if (!tx) return null;
    return <>
        <Select label="Correction" value={kind} disabled={disabled} options={kinds} onChange={id => { setKind(id as SimpleEditKind); setSplitId(''); setValue(''); }} />
        {kind !== 'description' && <Select label="Split" value={splitId} disabled={disabled} options={[{ id: '', label: 'Select split' }, ...tx.splits.map(s => ({ id: s.id, label: accountName(s.accountId), hint: `${s.value} · ${s.reconciled} · ${s.memo}` }))]} onChange={id => { setSplitId(id); setValue(''); }} />}
        <TransactionCorrectionPanel key={tx.id} book={book!} transaction={tx} disabled={disabled||count>=100||edits.some(e=>e.transactionId===tx.id&&['date','amount'].includes(e.kind))} onQueue={queueEdits}/>
        {before !== undefined && <>
          <Text style={{ color: colors.textSecondary }}>Current: {kind === 'account' ? accountName(before) : before || '(empty)'}</Text>
          {kind === 'account' ? <Select label="New account" value={value} disabled={disabled} options={[{ id: '', label: 'Select eligible account' }, ...eligible.map(a => ({ id: a.id, label: accountName(a.id), hint: a.type }))]} onChange={setValue} /> : kind==='cleared'?<Select label="New clearing status" value={value} disabled={disabled||!split||!canMarkCleared(book!,tx,split)} options={[{id:'',label:'Choose status'},{id:'n',label:'Uncleared'},{id:'c',label:'Cleared'}]} onChange={setValue}/>:
            <TextInput value={value} onChangeText={setValue} placeholder="New value (empty clears it)" placeholderTextColor={colors.textMuted} accessibilityLabel="Replacement text" style={inputStyle} editable={!disabled} maxLength={4096} />}
          <Button title="Queue reviewed correction" variant="outline" disabled={disabled || count >= 100 || (['account','cleared'].includes(kind) && !value)} onPress={queue} testID="gnucash-edit-queue" />
        </>}
      </>;
  };
  return <View style={styles.panel} testID="gnucash-protected-editor">
    <Text style={{ color: colors.text }}>Edit a protected copy</Text>
    <Text style={{ color: colors.textSecondary }}>Create and rename accounts, review balanced posting corrections and new transactions, then save a complete GnuCash file. Reconcile a single bank or credit account by matching statement balances and individual postings. Select the complete closed source book; cloud providers may offer a destination in the system Save As picker.</Text>
    {!session ? <Button title="Select original for editing" variant="outline" disabled={disabled} onPress={() => { open(); }} testID="gnucash-edit-open" /> : <>
      <Text style={{ color: colors.textSecondary }}>{book!.transactions.length} transactions · original snapshot protected · {count}/100 changes queued</Text>
      <ReconciliationPanel book={original!} disabled={disabled} otherChanges={count} onSave={saveReconciliation}/>
      <ContactEditPanel book={original!} disabled={disabled} otherChanges={count} onSave={saveContact}/>
      {canCreate&&<>
        <ContactCreatePanel book={original!} disabled={disabled||count>0} onCreate={createContact}/>
        <AccountEditPanel book={book!} original={original!} disabled={queueDisabled} onCreate={createAccount} onRename={queueAccount}/>
      </>}
      {accountChanges.map(a=><View key={a.id} style={styles.panel}>
        <Text style={{color:colors.text}}>{a.kind==='create'?`New ${a.type} account: ${accountName(a.id)}`:`Rename ${a.before} to ${a.name}`}</Text>
        <Button title="Remove account change" variant="outline" disabled={disabled} onPress={()=>removeAccount(a.id)}/>
      </View>)}
      <TextInput value={query} onChangeText={v => { setQuery(v); setTxId(''); setSplitId(''); setValue(''); }} placeholder="Search by date or description" placeholderTextColor={colors.textMuted} accessibilityLabel="Search book transactions" style={inputStyle} editable={!disabled} maxLength={200} />
      <Select label={`Transaction (${visible.length} of ${matches.length} matches)`} value={txId} disabled={disabled} options={[{ id: '', label: 'Select transaction' }, ...visible.map(t => ({ id: t.id, label: `${t.date} · ${t.description || '(No description)'}`, hint: `${t.splits.length} splits` }))]} onChange={id => { setTxId(id); setSplitId(''); setValue(''); }} />
      {renderTransaction()}
      {canCreate&&<BookAIProposalPanel book={book!} transactionId={txId} disabled={queueDisabled} runWork={work} onQueueEdits={queueEdits} onQueueJournal={queueJournal}/>}
      {edits.map((e, i) => <View key={`${e.kind}:${e.transactionId}:${e.splitId}`} style={styles.panel}>
        <Text style={{ color: colors.text }}>{book!.transactions.find(t => t.id === e.transactionId)?.date} · {editLabel(e.kind)}</Text>
        <Text style={{ color: colors.textSecondary }}>{e.kind === 'account' ? accountName(e.before) : e.before || '(empty)'} → {e.kind === 'account' ? accountName(e.after) : e.after || '(empty)'}</Text>
        <Button title={e.kind==='amount'||e.kind==='date'?'Remove all date/amount corrections for transaction':'Remove correction'} variant="outline" disabled={disabled} onPress={() => removeEdit(e,i)} />
      </View>)}
      {canCreate && <>
        <JournalEntryPanel book={book!} disabled={queueDisabled} onQueue={queueJournal} onQueueMany={queueMany} />
        <BusinessPanel companyId={companyId} book={book!} disabled={queueDisabled} onQueue={queueJournal} />
      </>}
      {journals.map(j => <View key={j.id} style={styles.panel}>
        <Text style={{ color: colors.text }}>New journal · {j.date} · {j.description} · {j.currency.replace('CURRENCY:', '')}</Text>
        {j.splits.map(row => <Text key={row.id} style={{ color: colors.textSecondary }}>{accountName(row.accountId)} · {display(rational(row.amount))}{row.memo ? ` · ${row.memo}` : ''}</Text>)}
        <Button title="Remove journal entry" variant="outline" disabled={disabled} onPress={() => setJournals(journals.filter(entry => entry.id !== j.id))} />
      </View>)}
      <Button title="Save edited GnuCash copy" disabled={disabled || !count} onPress={() => { save(); }} testID="gnucash-edit-save" />
      <Button title="Discard editing session" variant="outline" disabled={disabled} onPress={() => { work(close); }} />
    </>}
  </View>;
}
const styles = StyleSheet.create({ panel: { gap: 8, paddingVertical: 8 }, input: { borderWidth: 1, borderRadius: 8, padding: 8 } });

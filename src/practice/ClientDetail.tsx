/**
 * One client of the practice: stage, fee, deadlines, billable time and its invoice, the intake checklist, and the
 * engagement letter. Letters, questionnaires and invoices are drafts the person reads and sends; Atlas sends nothing.
 */
import React, { useState } from 'react';
import { Alert, Clipboard, Linking, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { useAboutMe } from '../stores/aboutMeStore';
import { writePdf } from '../services/pdf/pdfExport';
import { openFile } from '../atlasTools/deviceTools';
import { CLIENT_STAGES, REPEATS, addDeadline, dayText, duration, invoiceDraft, invoiceText, logTime, money, parseDay, recordInvoice, setPaid, toCents, toggleDeadline, unbilled, voidInvoice, type Billing, type Client, type Repeat } from './clients';
import { INTAKE_TEMPLATES, fillTemplate, intakeText } from './practiceKit';
import { usePractice } from './practiceStore';
import { ClientStatements } from './ClientStatements';
import { contactParts, mailLink, phoneLink, statusUpdate } from './clientList';
import { ContactLog, TermsChips, TimerControls } from './TimeTools';
import { invoiceAge } from './clientWork';
import { useBusinessDrafts } from './draftStore';
import { roleChat } from './TeamTab';
import { BUSINESS_ROLES } from './roles';
import { DayChips } from '../components/DayChips';

const BILLING: Array<{ id: Billing; label: string }> = [{ id: 'hourly', label: 'Hourly' }, { id: 'monthly', label: 'Monthly' }, { id: 'fixed', label: 'Fixed fee' }];

type Styles = ReturnType<typeof createStyles>;

/** Asks before something is removed for good. */
const confirmRemove = (title: string, message: string, go: () => void) =>
  Alert.alert(title, message, [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: go }]);
const Chips: React.FC<{ items: Array<{ id: string; label: string }>; on: (id: string) => boolean; pick: (id: string) => void; prefix: string; styles: Styles }> = ({ items, on, pick, prefix, styles }) => (
  <View style={styles.chips}>
    {items.map((i) => (
      <TouchableOpacity key={i.id} onPress={() => pick(i.id)} accessibilityRole="radio" accessibilityState={{ selected: on(i.id) }} style={[styles.chip, on(i.id) && styles.chipOn]} testID={`${prefix}-${i.id}`}>
        <Text style={on(i.id) ? styles.chipTextOn : styles.chipText}>{i.label}</Text>
      </TouchableOpacity>
    ))}
  </View>
);

const Deadlines: React.FC<{ client: Client; put: (c: Client) => void; styles: Styles }> = ({ client, put, styles }) => {
  const [label, setLabel] = useState('');
  const [due, setDue] = useState('');
  const [repeat, setRepeat] = useState<Repeat | 'once'>('once');
  const [error, setError] = useState<string | null>(null);
  const add = () => {
    const day = parseDay(due);
    if (day === null) { setError('Write the date as YYYY-MM-DD.'); return; }
    try { put(addDeadline(client, label, { due: day, repeat: repeat === 'once' ? undefined : repeat })); setLabel(''); setDue(''); setRepeat('once'); setError(null); } catch (e) { setError((e as Error).message); }
  };
  return (
    <>
      <Text style={styles.label}>Deadlines</Text>
      {client.deadlines.map((d) => (
        <TouchableOpacity key={d.id} onPress={() => put(toggleDeadline(client, d.id))} onLongPress={() => confirmRemove('Remove this deadline?', d.label, () => put({ ...client, deadlines: client.deadlines.filter((x) => x.id !== d.id) }))} accessibilityRole="checkbox" accessibilityState={{ checked: d.done }} accessibilityHint="Tap to mark done, hold to remove" testID={`client-deadline-${d.id}`}>
          <Text style={d.done ? styles.done : styles.text}>{`${d.done ? 'Done' : dayText(d.due)}  ${d.label}${d.repeat ? ` (${d.repeat})` : ''}`}</Text>
        </TouchableOpacity>
      ))}
      <TextInput value={label} onChangeText={setLabel} placeholder="What is due, such as Q4 estimated payment" style={styles.input} accessibilityLabel="Deadline" testID="client-deadline-label" />
      <TextInput value={due} onChangeText={setDue} placeholder="Due date, YYYY-MM-DD" style={styles.input} accessibilityLabel="Due date" testID="client-deadline-date" />
      <DayChips onPick={setDue} testID="client-deadline-day" />
      <Chips items={REPEATS} on={(id) => repeat === id} pick={(id) => setRepeat(id as Repeat | 'once')} prefix="client-repeat" styles={styles} />
      <Button title="Add deadline" variant="outline" onPress={add} disabled={!label.trim() || !due.trim()} testID="client-deadline-add" />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Text style={styles.meta}>Filing and payment dates depend on the client and the year. Check each one with the IRS or your state before you rely on it.</Text>
    </>
  );
};

const Hours: React.FC<{ client: Client; put: (c: Client) => void; styles: Styles; projectId?: string }> = ({ client, put, styles, projectId }) => {
  const business = usePractice((s) => s.getWorkspace(projectId).business);
  const [minutes, setMinutes] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const open = unbilled(client);
  // A timer started while the client was billed by the hour can still be stopped after the billing is changed.
  const timing = useBusinessDrafts((s) => s.timer?.clientId === client.id);
  const draft = invoiceDraft(client);
  const log = () => { try { put(logTime(client, { minutes: Number(minutes), note })); setMinutes(''); setNote(''); setMsg(null); } catch (e) { setMsg((e as Error).message); } };
  const invoice = async () => {
    try {
      const ref = `${dayText(Date.now()).replace(/-/g, '')}-${client.name.replace(/[^a-z0-9]/gi, '').slice(0, 6).toUpperCase()}`;
      const path = await writePdf(`Invoice ${ref} ${client.name}`, invoiceText(client, { from: business, ref }));
      // Making the PDF takes a while: record it on the client as it is now, so later edits stay.
      const now = usePractice.getState().getWorkspace(projectId).clients.find((c) => c.id === client.id);
      if (now) put(recordInvoice(now, { ref, cents: draft.totalCents, entryIds: client.billing === 'hourly' ? open.map((h) => h.id) : [] }));
      setMsg(`Invoice saved. ${await openFile(path)}`);
    } catch (e) { setMsg((e as Error).message); }
  };
  return (
    <>
      <Text style={styles.label}>Billable time</Text>
      {client.billing === 'hourly' ? (
        <>
          {open.map((h) => (
            <TouchableOpacity key={h.id} onLongPress={() => confirmRemove('Remove this time?', `${duration(h.minutes)} ${h.note}`.trim(), () => put({ ...client, hours: client.hours.filter((x) => x.id !== h.id) }))} accessibilityHint="Hold to remove" testID={`client-time-${h.id}`}>
              <Text style={styles.text}>{`${dayText(h.day)}  ${duration(h.minutes)}  ${h.note}`}</Text>
            </TouchableOpacity>
          ))}
          {open.length ? <Text style={styles.meta}>Hold a time entry to remove it.</Text> : null}
          <TextInput value={minutes} onChangeText={setMinutes} keyboardType="number-pad" placeholder="Minutes worked" style={styles.input} accessibilityLabel="Minutes worked" testID="client-minutes" />
          <TextInput value={note} onChangeText={setNote} placeholder="What you did" style={styles.input} accessibilityLabel="What you did" testID="client-time-note" />
          <Button title="Log time" variant="outline" onPress={log} disabled={!minutes.trim()} testID="client-log-time" />
        </>
      ) : null}
      {client.billing === 'hourly' || timing ? <TimerControls client={client} projectId={projectId} note={note} onMinutes={setMinutes} onSaid={setMsg} onStopped={() => setNote('')} /> : null}
      <TermsChips client={client} put={put} />
      <Text style={styles.text} testID="client-invoice-total">{`Next invoice: ${money(draft.totalCents)}${client.billing === 'hourly' ? ` for ${duration(open.reduce((s, h) => s + h.minutes, 0))}` : ''}`}</Text>
      <Button title="Make invoice PDF" onPress={invoice} disabled={draft.totalCents <= 0} testID="client-invoice" />
      {msg ? <Text style={styles.meta} testID="client-hours-msg">{msg}</Text> : null}
      {(client.invoices ?? []).map((i) => (
        <TouchableOpacity key={i.id} onPress={() => put(setPaid(client, i.id, !i.paid))} onLongPress={() => confirmRemove('Remove this invoice?', `${i.ref} for ${money(i.cents)}. Its time can be invoiced again.`, () => put(voidInvoice(client, i.id)))} accessibilityRole="checkbox" accessibilityState={{ checked: i.paid }} accessibilityHint="Tap to mark paid, hold to remove" testID={`client-invoice-${i.ref}`}>
          <Text style={i.paid ? styles.done : styles.text}>{`${i.paid ? 'Paid' : 'Unpaid'}  ${dayText(i.day)}  ${money(i.cents)}  ${i.ref}${i.paid ? '' : `  (${invoiceAge(i)})`}`}</Text>
        </TouchableOpacity>
      ))}
    </>
  );
};

const Paperwork: React.FC<{ client: Client; put: (c: Client) => void; styles: Styles; projectId?: string }> = ({ client, put, styles, projectId }) => {
  const { business, letterTemplate } = usePractice((s) => s.getWorkspace(projectId));
  const me = useAboutMe((s) => s.about.name);
  const [letter, setLetter] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const startIntake = (id: string) => {
    const t = INTAKE_TEMPLATES.find((x) => x.id === id);
    if (!t) return;
    const have = new Set(client.intake.map((d) => d.name));
    put({ ...client, intake: [...client.intake, ...t.documents.filter((d) => !have.has(d)).map((name) => ({ name, received: false }))] });
    Clipboard.setString(intakeText(t, client.name, me));
    setMsg(`The ${t.label.toLowerCase()} questionnaire is copied, ready to paste into your email. Its document list is below.`);
  };
  return (
    <>
      <Text style={styles.label}>Intake</Text>
      <Chips items={INTAKE_TEMPLATES} on={() => false} pick={startIntake} prefix="client-intake" styles={styles} />
      {client.intake.map((d) => (
        <TouchableOpacity key={d.name} onPress={() => put({ ...client, intake: client.intake.map((x) => (x.name === d.name ? { ...x, received: !x.received } : x)) })} accessibilityRole="checkbox" accessibilityState={{ checked: d.received }} testID={`client-doc-${d.name}`}>
          <Text style={d.received ? styles.done : styles.text}>{`${d.received ? 'Received' : 'Waiting'}  ${d.name}`}</Text>
        </TouchableOpacity>
      ))}
      <Text style={styles.label}>Engagement letter</Text>
      <Button title="Draft from my template" variant="outline" onPress={() => setLetter(fillTemplate(letterTemplate, client, { name: me, business }))} testID="client-letter" />
      {letter !== null ? (
        <>
          <TextInput value={letter} onChangeText={setLetter} multiline style={[styles.input, styles.multi]} accessibilityLabel="Engagement letter" testID="client-letter-text" />
          <Text style={styles.meta}>Have your letter checked for your state. Signing is for you and the client.</Text>
          <Button title="Copy letter" variant="outline" onPress={() => { Clipboard.setString(letter); setMsg('Letter copied.'); }} testID="client-letter-copy" />
          <Button title="Save letter as PDF" variant="outline" onPress={async () => { try { setMsg(await openFile(await writePdf(`Engagement letter ${client.name}`, letter))); } catch (e) { setMsg((e as Error).message); } }} testID="client-letter-pdf" />
        </>
      ) : null}
      {msg ? <Text style={styles.meta} testID="client-paper-msg">{msg}</Text> : null}
    </>
  );
};

/** Opens the person's own mail or phone app for the address or number in the contact box. */
function Reach({ client, styles }: { client: Client; styles: ReturnType<typeof createStyles> }) {
  const { email, phone } = contactParts(client.contact);
  const open = (url: string) => { Linking.openURL(url).catch(() => Alert.alert('Could not open', 'No app on this device takes that kind of link.')); };
  if (!email && !phone) return null;
  return (
    <View style={styles.reach}>
      {email ? <Button title="Email" size="small" variant="outline" onPress={() => open(mailLink(email, '', `Hi ${client.name},\n\n`))} testID="client-email" /> : null}
      {phone ? <Button title="Call" size="small" variant="outline" onPress={() => open(phoneLink(phone))} testID="client-call" /> : null}
    </View>
  );
}

/** Opens the consultant's chat about this client, with the deck skill on. Internal notes are not handed over. */
function ClientDeck({ client, projectId, styles }: { client: Client; projectId?: string; styles: ReturnType<typeof createStyles> }) {
  const navigation = useNavigation<any>();
  const [said, setSaid] = useState('');
  const open = () => {
    const conversationId = roleChat(BUSINESS_ROLES.find((r) => r.id === 'consultant')!, projectId);
    if (!conversationId) { setSaid('Choose or download a model first, under Models.'); return; }
    const services = client.services.length ? ` Services we provide them: ${client.services.join(', ')}.` : '';
    navigation.navigate('Chat', { conversationId, projectId, starter: `Build a slide deck for my client ${client.name} with the hire-your-mck skill.${services} Ask me what the deck should decide and what figures I have.` });
  };
  return (
    <View>
      <Button title="Make a client deck" size="small" variant="ghost" onPress={open} testID="client-deck" />
      {said ? <Text style={styles.meta}>{said}</Text> : null}
    </View>
  );
}

function StatusUpdate({ client, projectId, styles }: { client: Client; projectId?: string; styles: ReturnType<typeof createStyles> }) {
  const [said, setSaid] = useState('');
  const copy = () => {
    const text = statusUpdate(client, usePractice.getState().getWorkspace(projectId).records ?? [], dayText(Date.now()));
    if (text) Clipboard.setString(text);
    setSaid(text ? 'Status update copied. Internal notes are left out. Read it, then send it yourself.' : 'No open work or dates for this client yet.');
  };
  return (
    <View>
      <Button title="Copy a status update" size="small" variant="ghost" onPress={copy} testID="client-status-update" />
      {said ? <Text style={styles.meta} testID="client-status-said">{said}</Text> : null}
    </View>
  );
}

export const ClientDetail: React.FC<{ client: Client; projectId?: string }> = ({ client, projectId }) => {
  const styles = useThemedStyles(createStyles);
  const put = (c: Client) => usePractice.getState().put(c, projectId);
  const remove = (id: string) => usePractice.getState().remove(id, projectId);
  const [services, setServices] = useState(client.services.join(', '));
  // Saved when the field is left, so a comma being typed is not dropped.
  const saveServices = () => put({ ...client, services: services.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 12) });
  const [fee, setFee] = useState(client.feeCents ? money(client.feeCents).replace(/,/g, '') : '');
  const [feeError, setFeeError] = useState(false);
  const saveFee = () => {
    const cents = toCents(fee);
    setFeeError(cents === null && fee.trim() !== '');
    if (cents !== null) put({ ...client, feeCents: cents });
  };
  return (
    <View style={styles.box} testID={`client-detail-${client.id}`}>
      <Chips items={CLIENT_STAGES} on={(id) => client.stage === id} pick={(id) => put({ ...client, stage: id as Client['stage'] })} prefix="client-stage" styles={styles} />
      <TextInput value={client.contact} onChangeText={(t) => put({ ...client, contact: t.slice(0, 200) })} placeholder="Email or phone" style={styles.input} accessibilityLabel="Contact" testID="client-contact" />
      <Reach client={client} styles={styles} />
      <ContactLog client={client} put={put} />
      <StatusUpdate client={client} projectId={projectId} styles={styles} />
      <ClientDeck client={client} projectId={projectId} styles={styles} />
      <TextInput value={services} onChangeText={setServices} onBlur={saveServices} onSubmitEditing={saveServices} placeholder="Services, separated by commas" style={styles.input} accessibilityLabel="Services" testID="client-services" />
      <Chips items={BILLING} on={(id) => client.billing === id} pick={(id) => put({ ...client, billing: id as Billing })} prefix="client-billing" styles={styles} />
      <TextInput value={fee} onChangeText={setFee} onBlur={saveFee} onSubmitEditing={saveFee} keyboardType="decimal-pad" placeholder={client.billing === 'hourly' ? 'Hourly rate' : 'Fee'} style={styles.input} accessibilityLabel="Fee" testID="client-fee" />
      {feeError ? <Text style={styles.error} testID="client-fee-error">Write the fee as an amount, such as 85 or 1,200.50. The saved fee is unchanged.</Text> : null}
      <Deadlines client={client} put={put} styles={styles} />
      <Hours client={client} put={put} styles={styles} projectId={projectId} />
      <Paperwork client={client} put={put} styles={styles} projectId={projectId} />
      <ClientStatements client={client} />
      <Text style={styles.label}>Notes</Text>
      <TextInput value={client.notes} onChangeText={(t) => put({ ...client, notes: t.slice(0, 4000) })} multiline style={[styles.input, styles.multi]} accessibilityLabel="Notes" testID="client-notes" />
      <TouchableOpacity onPress={() => confirmRemove('Remove this client?', `${client.name}, with their deadlines, time and notes, will be removed.`, () => remove(client.id))} accessibilityRole="button" accessibilityLabel={`Remove ${client.name}`} testID="client-remove">
        <Text style={styles.meta}>Remove this client</Text>
      </TouchableOpacity>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  box: { gap: SPACING.sm, marginTop: SPACING.sm },
  reach: { flexDirection: 'row' as const, gap: SPACING.xs },
  chips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  chip: { paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, borderRadius: 14, borderWidth: 1, borderColor: colors.border },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  chipTextOn: { ...TYPOGRAPHY.bodySmall, color: colors.background },
  label: { ...TYPOGRAPHY.label, color: colors.textMuted, marginTop: SPACING.sm },
  text: { ...TYPOGRAPHY.body, color: colors.textSecondary },
  done: { ...TYPOGRAPHY.body, color: colors.textMuted },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  error: { ...TYPOGRAPHY.bodySmall, color: colors.error },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm },
  multi: { minHeight: 140, textAlignVertical: 'top' as const },
});

/** What needs doing today: deadlines, unpaid invoices, time not yet invoiced and lead follow-ups, across clients. */
import React, { useState } from 'react';
import { Clipboard, Linking, Text, TouchableOpacity, View } from 'react-native';
import { Button } from '../components/Button';
import { saveText } from '../study/exportFiles';
import { calendarFile } from './calendarFile';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { leadsOf, useLeads } from '../leads/leadStore';
import { dayText, deadlinesSoon, dueWords, duration, lineCents, money, unbilled, unpaid, yearMoney } from './clients';
import { contactParts, mailLink } from './clientList';
import { usePractice } from './practiceStore';
import { isClosedStage } from '../business/leadPipeline';
import { useBusinessDrafts } from './draftStore';
import { changedSince, completeRecords, dueRecords, expenseTotals, finishedStatus, inPeriod, kindDef, postponeRecords, putBack, type BusinessRecord, type RecordChange } from './register';
import { useLayoutClass } from '../hooks/useLayoutClass';
import { BookkeeperFiles, MonthTime, QuietClients, RunningTimer } from './TodayExtras';
import { moneyExtras } from './todayMoney';

const paymentReminder = (name: string, invoice: { ref: string; day: number; cents: number }): string =>
  `Hi ${name},\n\nInvoice ${invoice.ref} for ${money(invoice.cents)}, sent on ${dayText(invoice.day)}, is still open. Could you let me know when to expect it? If it has already gone, thank you and please ignore this.`;

export const TodayTab: React.FC<{ projectId?: string; onOpen: (clientId: string) => void }> = ({ projectId, onOpen }) => {
  const styles = useThemedStyles(createStyles);
  const clients = usePractice((s) => s.getWorkspace(projectId).clients);
  const leads = useLeads((s) => leadsOf(s.byProject, projectId));
  const records = usePractice((s) => s.getWorkspace(projectId).records) ?? [];
  // Boxes are hidden per window size, so a phone can show fewer than a desktop.
  const { layoutClass } = useLayoutClass();
  const hidden = useBusinessDrafts((s) => s.hidden[layoutClass]) ?? [];
  const [choosing, setChoosing] = useState(false);
  const now = Date.now();
  const today = dayText(now);
  const due = deadlinesSoon(clients, now, 7);
  const owed = unpaid(clients);
  const toBill = clients.map((c) => ({ c, minutes: c.billing === 'hourly' ? unbilled(c).reduce((s, h) => s + h.minutes, 0) : 0 })).filter((x) => x.minutes);
  const followUps = leads.filter((l) => l.nextStep && l.nextStepDue && l.nextStepDue <= today && !isClosedStage(l.queueStatus));

  const soon = dueRecords(records, today);
  const changed = changedSince(records, now - 7 * 86_400_000).slice(0, 8);
  const year = new Date(now).getFullYear();
  const made = yearMoney(clients, year);
  const spent = expenseTotals(inPeriod(records.filter((r) => r.kind === 'expense'), 'year', today));
  // Old unpaid money is shown even in a year with nothing dated in it yet.
  const thisYear = made.count || spent.total || spent.unreadable ? [
    `Invoiced: ${money(made.invoiced)}. Paid of that: ${money(made.paid)}. Still open: ${money(made.open)}.`,
    `Expenses: ${spent.total.toFixed(2)}${spent.unreadable ? ` (${spent.unreadable} without a readable amount)` : ''}.`,
  ] : [];
  const moneyRows = [...thisYear, ...moneyExtras(clients, { year, paidCents: made.paid, expenses: spent.total, now })];
  // One message per unpaid invoice, for clients with an email address in their contact box.
  const mailable = owed.flatMap((o) => { const { email } = contactParts(o.client.contact); return email ? [{ ...o, email }] : []; });
  const remind = (o: (typeof mailable)[number]) => {
    Linking.openURL(mailLink(o.email, `Invoice ${o.invoice.ref}`, paymentReminder(o.client.name, o.invoice))).catch(() => setSaid('No mail app on this device takes that link. Use Copy payment reminders.'));
  };
  const [said, setSaid] = useState('');
  const copySummary = () => {
    Clipboard.setString([`Business summary, ${today}`,
      ...due.map((d) => `Deadline: ${d.client.name}, ${d.deadline.label} (${dueWords(d.days)})`),
      ...soon.map((r) => `${kindDef(r.kind).label}: ${r.title} (${r.due})`),
      `Owed to you: ${money(owed.reduce((sum, o) => sum + o.invoice.cents, 0))}`,
      ...followUps.map((l) => `Follow up: ${l.title}, ${l.nextStep}`),
    ].join('\n'));
    setSaid('Summary copied.');
  };
  const saveDates = () => {
    const file = calendarFile(clients, records);
    if (!file.count) { setSaid('No open dates to put in a calendar.'); return; }
    saveText(`business-dates-${today}.ics`, file.text)
      .then((where) => setSaid(where ? `Saved ${file.count} dates to ${where}.` : 'Not saved.'))
      .catch((e: Error) => setSaid(`Could not save the file: ${e.message}`));
  };
  const line = (r: (typeof records)[number], extra: string) => <Text key={r.id} style={extra && r.due < today ? styles.late : styles.text}>{`${kindDef(r.kind).label}: ${r.title}${extra ? ` (${extra})` : ''}`}</Text>;
  const [undo, setUndo] = useState<RecordChange | null>(null);
  const write = (next: BusinessRecord[]) => usePractice.getState().setRecords(next, projectId);
  const change = (after: BusinessRecord[]) => { setUndo({ before: records, after }); write(after); };
  const takeBack = () => { if (undo) write(putBack(records, undo)); setUndo(null); };
  // A due record can be finished or moved without leaving Today.
  const task = (r: BusinessRecord) => (
    <View key={r.id} style={styles.row}>
      {line(r, r.due)}
      {finishedStatus(r.kind) ? <Button title="Done" size="small" variant="ghost" onPress={() => change(completeRecords(records, new Set([r.id])))} testID={`today-done-${r.id}`} /> : null}
      <Button title="Next week" size="small" variant="ghost" onPress={() => change(postponeRecords(records, new Set([r.id]), today))} testID={`today-later-${r.id}`} />
    </View>
  );
  const boxes = [['money', 'This year'], ['due', 'Deadlines'], ['records', 'Work due'], ['owed', 'Owed'], ['unbilled', 'Time to invoice'], ['month', 'Time this month'], ['quiet', 'Quiet clients'], ['leads', 'Lead follow-ups'], ['changed', 'Changed this week']] as const;
  const card = ({ id, title, empty, rows }: { id: string; title: string; empty: string; rows: React.ReactNode[] }) => hidden.includes(id) ? null : (
    <View style={styles.card} testID={`today-${id}`}>
      <Text style={styles.title}>{title}</Text>
      {rows.length ? rows : <Text style={styles.meta}>{empty}</Text>}
    </View>
  );
  const row = (row_: { key: string; clientId: string; text: string; late?: boolean }) => (
    <TouchableOpacity key={row_.key} onPress={() => onOpen(row_.clientId)} accessibilityRole="button" testID={`today-row-${row_.key}`}>
      <Text style={row_.late ? styles.late : styles.text}>{row_.text}</Text>
    </TouchableOpacity>
  );
  return (
    <View style={styles.grid} testID="practice-today">
      <RunningTimer projectId={projectId} />
      {card({ id: 'money', title: `${year} so far`, empty: 'No invoices or expenses dated this year.', rows: moneyRows.map((text) => <Text key={text} style={styles.text}>{text}</Text>) })}
      {card({ id: 'due', title: 'Due this week', empty: 'No deadlines in the next 7 days.', rows: due.map((d) => row({ key: d.deadline.id, clientId: d.client.id, text: `${d.client.name}: ${d.deadline.label} (${dueWords(d.days)})`, late: d.days < 0 })) })}
      {card({ id: 'records', title: 'Work, meetings and admin due', empty: 'Nothing from Records is due in the next 7 days.', rows: soon.map(task) })}
      {undo ? <Button title="Undo the last change" size="small" variant="outline" onPress={takeBack} testID="today-undo" /> : null}
      {card({ id: 'owed', title: `Owed to you: ${money(owed.reduce((s, o) => s + o.invoice.cents, 0))}`, empty: 'No unpaid invoices.', rows: owed.map((o) => row({ key: o.invoice.id, clientId: o.client.id, text: `${o.client.name}: ${money(o.invoice.cents)}, sent ${dayText(o.invoice.day)}` })) })}
      {owed.length ? <Button title="Copy payment reminders" size="small" variant="ghost" onPress={() => { Clipboard.setString(owed.map((o) => paymentReminder(o.client.name, o.invoice)).join('\n\n---\n\n')); setSaid(`${owed.length} ${owed.length === 1 ? 'reminder' : 'reminders'} copied. Send them yourself.`); }} testID="today-reminders" /> : null}
      {mailable.length ? (
        <View style={styles.row}>
          {mailable.slice(0, 8).map((o) => <Button key={o.invoice.id} title={`Email ${o.client.name} about ${o.invoice.ref}`} size="small" variant="ghost" onPress={() => remind(o)} testID={`today-mail-${o.invoice.ref}`} />)}
        </View>
      ) : null}
      {card({ id: 'unbilled', title: 'Time to invoice', empty: 'All logged time is invoiced.', rows: toBill.map((x) => row({ key: x.c.id, clientId: x.c.id, text: `${x.c.name}: ${duration(x.minutes)}, ${money(lineCents(x.minutes, x.c.feeCents))}` })) })}
      {hidden.includes('month') ? null : <MonthTime clients={clients} onOpen={onOpen} />}
      {hidden.includes('quiet') ? null : <QuietClients projectId={projectId} clients={clients} onOpen={onOpen} />}
      {card({ id: 'leads', title: 'Lead follow-ups', empty: 'No follow-ups due.', rows: followUps.map((l) => <Text key={l.id} style={styles.text}>{`${l.title}: ${l.nextStep} (${l.nextStepDue})`}</Text>) })}
      {card({ id: 'changed', title: 'Changed this week', empty: 'No records changed in the last 7 days.', rows: changed.map((r) => line(r, '')) })}
      <BookkeeperFiles clients={clients} />
      <View style={styles.choose}>
        <View style={styles.row}>
          <Button title="Copy this summary" size="small" variant="outline" onPress={copySummary} testID="today-copy" />
          <Button title="Save dates to a calendar file" size="small" variant="ghost" onPress={saveDates} testID="today-calendar" />
        </View>
        {said ? <Text style={styles.meta} testID="today-said">{said}</Text> : null}
        <TouchableOpacity onPress={() => setChoosing((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: choosing }} testID="today-choose"><Text style={styles.meta}>{choosing ? 'Done choosing' : 'Choose what shows here'}</Text></TouchableOpacity>
        {choosing ? boxes.map(([id, label]) => (
          <TouchableOpacity key={id} onPress={() => useBusinessDrafts.getState().toggleBox(layoutClass, id)} accessibilityRole="checkbox" accessibilityState={{ checked: !hidden.includes(id) }} testID={`today-toggle-${id}`}>
            <Text style={styles.text}>{`${hidden.includes(id) ? 'Hidden' : 'Shown'}: ${label}`}</Text>
          </TouchableOpacity>
        )) : null}
      </View>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  grid: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.sm },
  card: { flexGrow: 1, flexBasis: 260, padding: SPACING.md, gap: SPACING.xs, borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.surface },
  title: { ...TYPOGRAPHY.label, color: colors.textMuted },
  choose: { width: '100%' as const, gap: SPACING.xs },
  row: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  text: { ...TYPOGRAPHY.body, color: colors.text },
  late: { ...TYPOGRAPHY.body, color: colors.error },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
});

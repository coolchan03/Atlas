/** The practice screen's other tabs: deadlines across clients, the setup checklist, the pricing helper, and finding clients. */
import React, { useState } from 'react';
import { LeadsCard } from '../leads/LeadsCard';
import { Clipboard, Linking, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { useAboutMe } from '../stores/aboutMeStore';
import { dayText, deadlinesSoon, dueWords, money, pipeline, toCents, toggleDeadline, type Client, type Deadline } from './clients';
import { postponeDeadline } from './clientWork';
import { SETUP_CHECKLIST, pricing } from './practiceKit';
import { usePractice } from './practiceStore';
import { draftOutreach } from './practiceWriting';

const WINDOWS = [{ days: 7, label: '7 days' }, { days: 30, label: '30 days' }, { days: 60, label: '60 days' }, { days: 3660, label: 'All' }];

export const DeadlinesTab: React.FC<{ projectId?: string }> = ({ projectId }) => {
  const styles = useThemedStyles(createStyles);
  const clients = usePractice((s) => s.getWorkspace(projectId).clients);
  const [days, setDays] = useState(60);
  const [undo, setUndo] = useState<{ clientId: string; deadlineId: string; due?: number } | null>(null);
  const [said, setSaid] = useState('');
  const soon = deadlinesSoon(clients, Date.now(), days);
  // Always the client as saved now, so two quick presses do not overwrite each other.
  const change = (clientId: string, apply: (c: Client) => Client) => {
    const now = usePractice.getState().getWorkspace(projectId).clients.find((c) => c.id === clientId);
    if (now) usePractice.getState().put(apply(now), projectId);
  };
  // Ticking a repeating one adds its next date, so it has no Undo here; it can be unticked on the client.
  const done = (clientId: string, d: Deadline) => {
    change(clientId, (c) => toggleDeadline(c, d.id));
    setUndo(d.repeat ? null : { clientId, deadlineId: d.id });
    setSaid(d.repeat ? `${d.label} is done. Its next date is listed.` : `${d.label} is done.`);
  };
  const later = (clientId: string, d: Deadline) => {
    change(clientId, (c) => postponeDeadline(c, d.id));
    setUndo({ clientId, deadlineId: d.id, due: d.due });
    setSaid(`${d.label} moved a week.`);
  };
  const takeBack = () => {
    if (!undo) return;
    const { clientId, deadlineId, due } = undo;
    change(clientId, (c) => (due === undefined ? toggleDeadline(c, deadlineId) : { ...c, deadlines: c.deadlines.map((d) => (d.id === deadlineId ? { ...d, due, updatedAt: Date.now() } : d)).sort((a, b) => a.due - b.due) }));
    setUndo(null);
    setSaid('');
  };
  return (
    <View style={styles.box} testID="practice-deadlines">
      <View style={styles.actions}>
        {WINDOWS.map((w) => <Button key={w.days} title={w.label} size="small" variant={days === w.days ? 'primary' : 'outline'} onPress={() => setDays(w.days)} testID={`deadlines-window-${w.days}`} />)}
      </View>
      {soon.length === 0 ? <Text style={styles.meta}>{days === 3660 ? 'No open deadlines.' : `Nothing due in the next ${days} days.`} Add deadlines on each client.</Text> : null}
      {soon.map(({ client, deadline, days: left }) => (
        <View key={deadline.id} style={styles.actions}>
          <Text style={left < 0 ? styles.late : styles.text} testID={`practice-due-${deadline.id}`}>{`${dayText(deadline.due)}  ${client.name}: ${deadline.label} (${dueWords(left)})`}</Text>
          <Button title="Done" size="small" variant="ghost" onPress={() => done(client.id, deadline)} testID={`deadlines-done-${deadline.id}`} />
          {deadline.repeat ? null : <Button title="Next week" size="small" variant="ghost" onPress={() => later(client.id, deadline)} testID={`deadlines-later-${deadline.id}`} />}
        </View>
      ))}
      {said ? <Text style={styles.meta} testID="deadlines-said">{said}</Text> : null}
      {undo ? <Button title="Undo the last change" size="small" variant="outline" onPress={takeBack} testID="deadlines-undo" /> : null}
    </View>
  );
};

export const SetupTab: React.FC<{ projectId?: string }> = ({ projectId }) => {
  const styles = useThemedStyles(createStyles);
  const { setupDone, business, letterTemplate } = usePractice((s) => s.getWorkspace(projectId));
  const set = usePractice((s) => s.set);
  const toggle = (id: string) => set({ setupDone: setupDone.includes(id) ? setupDone.filter((x) => x !== id) : [...setupDone, id] }, projectId);
  return (
    <View style={styles.box} testID="practice-setup">
      <Text style={styles.meta}>A starting list, not legal or tax advice. Rules differ by state, so check each step for yours.</Text>
      <TextInput value={business} onChangeText={(t) => set({ business: t.slice(0, 120) }, projectId)} placeholder="Your business name" style={styles.input} accessibilityLabel="Business name" testID="practice-business" />
      {SETUP_CHECKLIST.map((item) => (
        <View key={item.id} style={styles.item}>
          <TouchableOpacity onPress={() => toggle(item.id)} accessibilityRole="checkbox" accessibilityState={{ checked: setupDone.includes(item.id) }} testID={`practice-setup-${item.id}`}>
            <Text style={setupDone.includes(item.id) ? styles.done : styles.name}>{`${setupDone.includes(item.id) ? 'Done' : 'To do'}  ${item.label}`}</Text>
          </TouchableOpacity>
          <Text style={styles.meta}>{item.detail}</Text>
          {item.source ? <Text style={styles.link} onPress={() => { void Linking.openURL(item.source!.url); }} accessibilityRole="link">{item.source.title}</Text> : null}
        </View>
      ))}
      <Text style={styles.label}>Engagement letter template</Text>
      <Text style={styles.meta}>Fill-ins: {'{{client}} {{date}} {{services}} {{fee}} {{your_name}} {{business}}'}</Text>
      <TextInput value={letterTemplate} onChangeText={(t) => set({ letterTemplate: t.slice(0, 20000) }, projectId)} multiline style={[styles.input, styles.multi]} accessibilityLabel="Letter template" testID="practice-template" />
    </View>
  );
};

export const PricingTab: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const [income, setIncome] = useState('60000');
  const [costs, setCosts] = useState('6000');
  const [hours, setHours] = useState('25');
  const [weeks, setWeeks] = useState('46');
  const [packageHours, setPackageHours] = useState('5');
  let result: ReturnType<typeof pricing> | null = null;
  let error = '';
  try {
    const i = toCents(income); const c = toCents(costs);
    if (i === null || c === null) throw new Error('Write the amounts as plain numbers.');
    result = pricing({ targetIncomeCents: i, yearlyCostsCents: c, billableHoursPerWeek: Number(hours), weeksPerYear: Number(weeks) });
  } catch (e) { error = (e as Error).message; }
  const pkg = result ? result.monthlyPackage(Number(packageHours) || 0) : 0;
  const field = (label: string, [value, set]: [string, (t: string) => void], id: string) => (
    <View style={styles.row}><Text style={styles.text}>{label}</Text><TextInput value={value} onChangeText={set} keyboardType="decimal-pad" style={[styles.input, styles.small]} accessibilityLabel={label} testID={id} /></View>
  );
  return (
    <View style={styles.box} testID="practice-pricing">
      {field('Income you want a year', [income, setIncome], 'pricing-income')}
      {field('Business costs a year', [costs, setCosts], 'pricing-costs')}
      {field('Billable hours a week', [hours, setHours], 'pricing-hours')}
      {field('Working weeks a year', [weeks, setWeeks], 'pricing-weeks')}
      {field('Hours in a monthly package', [packageHours, setPackageHours], 'pricing-package-hours')}
      {result ? (
        <>
          <Text style={styles.name} testID="pricing-hourly">{`Hourly rate: ${money(result.hourlyCents)}`}</Text>
          <Text style={styles.text}>{`(${money(toCents(income)! + toCents(costs)!)} / ${result.billableHours} billable hours)`}</Text>
          <Text style={styles.name} testID="pricing-package">{`Monthly package of ${packageHours} hours: ${money(pkg)}`}</Text>
          <Text style={styles.text} testID="pricing-break-even">{`Clients on that package to cover your costs: ${result.clientsToBreakEven(pkg) ?? 'n/a'}`}</Text>
        </>
      ) : <Text style={styles.error}>{error}</Text>}
    </View>
  );
};

export const FindClientsTab: React.FC<{ projectId?: string }> = ({ projectId }) => {
  const styles = useThemedStyles(createStyles);
  const { clients, idealClient, business } = usePractice((s) => s.getWorkspace(projectId));
  const set = usePractice((s) => s.set);
  const me = useAboutMe((s) => s.about.name);
  const leads = clients.filter((c) => c.stage === 'lead');
  const counts = pipeline(clients);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const draft = async (id: string) => {
    const lead = clients.find((c) => c.id === id); if (!lead) return;
    setBusy(id); setMsg(null);
    try { setDrafts({ ...drafts, [id]: await draftOutreach({ idealClient, lead: lead.name, leadNotes: lead.notes, me, business, services: lead.services.join(', ') }) }); }
    catch (e) { setMsg((e as Error).message); } finally { setBusy(null); }
  };
  return (
    <View style={styles.box} testID="practice-find">
      <Text style={styles.text} testID="practice-pipeline">{`${counts.lead} leads, ${counts.proposal} proposals out, ${counts.active} clients.`}</Text>
      <Text style={styles.label}>Who you want as clients</Text>
      <TextInput value={idealClient} onChangeText={(t) => set({ idealClient: t.slice(0, 1000) }, projectId)} multiline placeholder="For example: restaurants and food trucks in Austin with under 20 staff, behind on their books" style={[styles.input, styles.multi]} accessibilityLabel="Ideal client" testID="practice-ideal" />
      <LeadsCard kind="clients" projectId={projectId} defaultQuery={idealClient} />
      {leads.length === 0 ? <Text style={styles.meta}>Add people as leads on the Clients tab, with a note on what you know about them, to draft a first message.</Text> : null}
      {leads.map((l) => (
        <View key={l.id} style={styles.item}>
          <Text style={styles.name}>{l.name}</Text>
          <Button title={busy === l.id ? 'Writing' : 'Draft a first message'} variant="outline" onPress={() => { void draft(l.id); }} disabled={!!busy} testID={`practice-outreach-${l.id}`} />
          {drafts[l.id] ? (
            <>
              <TextInput value={drafts[l.id]} onChangeText={(t) => setDrafts({ ...drafts, [l.id]: t })} multiline style={[styles.input, styles.multi]} accessibilityLabel={`Message to ${l.name}`} testID={`practice-outreach-text-${l.id}`} />
              <Button title="Copy message" variant="outline" onPress={() => { Clipboard.setString(drafts[l.id]); setMsg('Copied. Send it from your own email or messages.'); }} testID={`practice-outreach-copy-${l.id}`} />
            </>
          ) : null}
        </View>
      ))}
      {msg ? <Text style={styles.meta}>{msg}</Text> : null}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  box: { gap: SPACING.sm },
  actions: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, alignItems: 'center' as const, gap: SPACING.xs },
  item: { gap: SPACING.xs, paddingVertical: SPACING.xs },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const, gap: SPACING.sm },
  label: { ...TYPOGRAPHY.label, color: colors.textMuted, marginTop: SPACING.sm },
  name: { ...TYPOGRAPHY.body, color: colors.text },
  text: { ...TYPOGRAPHY.body, color: colors.textSecondary, flexShrink: 1 },
  done: { ...TYPOGRAPHY.body, color: colors.textMuted },
  late: { ...TYPOGRAPHY.body, color: colors.error },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  link: { ...TYPOGRAPHY.bodySmall, color: colors.primary },
  error: { ...TYPOGRAPHY.bodySmall, color: colors.error },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm },
  small: { width: 120 },
  multi: { minHeight: 100, textAlignVertical: 'top' as const },
});

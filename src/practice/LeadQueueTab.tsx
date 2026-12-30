/**
 * Lead queue for one Business project: evidence-backed public leads with fit confidence and review flags,
 * queue stages, next-step reminders with an owner and due date, brand-voice outreach drafts for the person to
 * review and send themselves, and a weekly pipeline review. Nothing here sends or contacts anyone.
 */
import React, { useMemo, useState } from 'react';
import { Clipboard, Linking, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useThemedStyles } from '../theme/useThemedStyles';
import { useTheme, type ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { useBusinessProfile } from '../business/businessProfile';
import type { BusinessProfile } from '../business/businessProfile';
import {
  CONTACT_STAGES, LEAD_QUEUE_STATUSES, draftOutreachInVoice, isIsoDay, queueStatusLabel, weeklyPipelineReview,
  type LeadQueueStatus, type WeeklyMetrics,
} from '../business/leadPipeline';
import { useLeads, type LeadQueuePatch, type StoredLead } from '../leads/leadStore';
import { defaultLeadQuery, leadSourceLabel, runLeadSearch } from '../leads/runLeadSearch';
import { usePractice } from './practiceStore';
import { newClient } from './clients';
import { useOutreach } from '../outreach/outreachStore';
import type { Prospect } from '../outreach/outreach';

const EMPTY_LEADS: StoredLead[] = [];
import { csvEscapeCell } from '../business/socialCalendarCsv';
import { useBusinessDrafts } from './draftStore';

const EMPTY_PROSPECTS: Prospect[] = [];

const dayText = (at?: number): string => {
  if (!at || !Number.isFinite(at)) return 'date unknown';
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

interface LeadCardProps {
  lead: StoredLead;
  projectId?: string;
  profile: BusinessProfile;
}

/** Snooze or finish a planned next step. */
const FollowUp: React.FC<{ lead: StoredLead; projectId?: string; onMoved: (due: string, said: string) => void }> = ({ lead, projectId, onMoved }) => {
  const styles = useThemedStyles(createStyles);
  const updateLead = useLeads((s) => s.updateLead);
  if (!lead.nextStep && !lead.nextStepDue) return null;
  const snooze = () => { const next = dayText(Date.now() + 7 * 86_400_000); updateLead(lead.id, { nextStepDue: next }, projectId); onMoved(next, `Moved to ${next}.`); };
  const done = () => { updateLead(lead.id, { nextStep: '', nextStepDue: '' }, projectId); onMoved('', 'Follow-up done.'); };
  return (
    <View style={styles.row}>
      <Button title="Snooze a week" size="small" variant="ghost" onPress={snooze} testID={`biz-leads-snooze-${lead.id}`} />
      <Button title="Done" size="small" variant="ghost" onPress={done} testID={`biz-leads-done-${lead.id}`} />
    </View>
  );
};

const LeadCard: React.FC<LeadCardProps> = ({ lead, projectId, profile }) => {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const updateLead = useLeads((s) => s.updateLead);
  const [nextStep, setNextStep] = useState(lead.nextStep ?? '');
  const [due, setDue] = useState(lead.nextStepDue ?? '');
  const [owner, setOwner] = useState(lead.owner ?? '');
  const [draft, setDraft] = useState(lead.outreachDraft ?? '');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const setStage = (stage: LeadQueueStatus) => {
    const patch: LeadQueuePatch = { queueStatus: stage };
    if (CONTACT_STAGES.includes(stage)) patch.lastContactAt = Date.now();
    if (stage === 'signed') patch.status = 'saved';
    if (stage === 'not-a-fit') patch.status = 'dismissed';
    updateLead(lead.id, patch, projectId);
    setNote(`Stage set to ${queueStatusLabel(stage)}. Nothing was sent.`);
  };

  const saveNext = () => {
    const cleanDue = due.trim();
    if (cleanDue && !isIsoDay(cleanDue)) {
      setError('Use a real due date in YYYY-MM-DD form.');
      return;
    }
    setError('');
    updateLead(lead.id, {
      nextStep: nextStep.trim().slice(0, 240), nextStepDue: cleanDue, owner: owner.trim().slice(0, 80),
    }, projectId);
    setNote(nextStep.trim() ? 'Next step saved. Reminder shows here and in the weekly review when due.' : 'Next step cleared.');
  };

  const draftNow = () => {
    const made = draftOutreachInVoice(profile, lead);
    const full = `Subject: ${made.subject}\n\n${made.body}`;
    setDraft(full);
    updateLead(lead.id, { outreachDraft: full }, projectId);
    setNote(made.boundary);
  };

  const saveDraft = () => {
    updateLead(lead.id, { outreachDraft: draft }, projectId);
    setNote('Draft saved on this lead. Nothing was sent.');
  };

  const copyDraft = () => {
    Clipboard.setString(draft);
    setNote('Draft copied. Review it and send it yourself. Nothing is sent automatically.');
  };

  const addToClients = () => {
    const name = lead.title.replace(/\s+/g, ' ').trim().slice(0, 80) || lead.url;
    if (usePractice.getState().getWorkspace(projectId).clients.some((c) => c.name.toLowerCase() === name.toLowerCase())) { setNote('A client with this name is already listed.'); return; }
    const added = usePractice.getState().add({ ...newClient(name, { contact: lead.url.slice(0, 200), stage: 'lead' }), notes: (lead.fitRationale ?? lead.snippet ?? '').slice(0, 4000) }, projectId);
    setNote(added ? 'Added to Clients as a lead.' : 'The client list is full.');
  };

  const markReviewed = () => {
    updateLead(lead.id, { reviewState: 'clear' }, projectId);
    setNote('Marked as reviewed by a person.');
  };

  const confidence = typeof lead.fitConfidence === 'number' ? `Fit ${Math.round(lead.fitConfidence * 100)}%` : 'Not scored yet';
  const evidence = lead.evidenceKind === 'direct' ? 'Direct evidence' : lead.evidenceKind === 'inferred' ? 'Inferred match' : 'No profile fit';
  const needsReview = lead.reviewState === 'needs-review';

  return (
    <View style={styles.card} testID={`biz-leads-card-${lead.id}`}>
      <TouchableOpacity onPress={() => { void Linking.openURL(lead.url); }} accessibilityRole="link" testID={`biz-leads-open-${lead.id}`}>
        <Text style={styles.name}>{lead.title}</Text>
      </TouchableOpacity>
      <Text style={styles.meta}>{`From ${leadSourceLabel(lead.source)}${lead.place ? ` · ${lead.place}` : ''} · found ${dayText(lead.foundAt)}`}</Text>
      {Date.now() - lead.foundAt > 30 * 86_400_000 ? <Text style={styles.error}>Found over 30 days ago. Check the post is still open.</Text> : null}
      <Text style={styles.source} selectable testID={`biz-leads-source-${lead.id}`}>{lead.url}</Text>
      <View style={styles.badges}>
        <Text style={styles.badge}>{`${evidence} · ${confidence}`}</Text>
        {needsReview ? <Text style={styles.warnBadge} testID={`biz-leads-review-${lead.id}`}>Needs human review</Text> : <Text style={styles.okBadge}>Reviewed</Text>}
        <Text style={styles.badge}>{`Stage: ${queueStatusLabel(lead.queueStatus)}`}</Text>
      </View>
      {lead.snippet ? <Text style={styles.text}>{lead.snippet}</Text> : null}
      {lead.fitRationale ? <Text style={styles.text} testID={`biz-leads-fit-${lead.id}`}>{lead.fitRationale}</Text> : (
        <Text style={styles.meta}>No Business Profile was saved when this lead was found, so fit was not scored.</Text>
      )}
      {lead.evidenceQuote ? <Text style={styles.quote}>{`Evidence: “${lead.evidenceQuote}”`}</Text> : null}
      {needsReview ? (
        <Button title="Mark reviewed" size="small" variant="outline" onPress={markReviewed} testID={`biz-leads-reviewed-${lead.id}`} />
      ) : null}

      <Button title="Add to clients" size="small" variant="ghost" onPress={addToClients} testID={`biz-leads-to-client-${lead.id}`} />
      <Text style={styles.label}>Queue stage</Text>
      <View style={styles.chips}>
        {LEAD_QUEUE_STATUSES.map((stage) => (
          <TouchableOpacity
            key={stage.id}
            onPress={() => setStage(stage.id)}
            accessibilityRole="button"
            accessibilityState={{ selected: (lead.queueStatus ?? 'new') === stage.id }}
            style={[styles.chip, (lead.queueStatus ?? 'new') === stage.id && styles.chipOn]}
            testID={`biz-leads-stage-${lead.id}-${stage.id}`}
          >
            <Text style={(lead.queueStatus ?? 'new') === stage.id ? styles.chipTextOn : styles.chipText}>{stage.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={styles.label}>Next step and reminder</Text>
      <TextInput
        value={nextStep} onChangeText={setNextStep} placeholder="For example: Send a short note about bookkeeping"
        placeholderTextColor={colors.textSecondary} style={styles.input} accessibilityLabel="Next step" testID={`biz-leads-next-${lead.id}`}
      />
      <View style={styles.row}>
        <TextInput
          value={due} onChangeText={setDue} placeholder="Due YYYY-MM-DD"
          placeholderTextColor={colors.textSecondary} style={[styles.input, styles.grow]} accessibilityLabel="Next step due date" testID={`biz-leads-due-${lead.id}`}
        />
        <TextInput
          value={owner} onChangeText={setOwner} placeholder="Owner"
          placeholderTextColor={colors.textSecondary} style={[styles.input, styles.owner]} accessibilityLabel="Next step owner" testID={`biz-leads-owner-${lead.id}`}
        />
      </View>
      <Button title="Save next step" size="small" variant="outline" onPress={saveNext} testID={`biz-leads-save-next-${lead.id}`} />
      <FollowUp lead={lead} projectId={projectId} onMoved={(next, said) => { setDue(next); if (!next) setNextStep(''); setNote(said); }} />
      {error ? <Text style={styles.error} testID={`biz-leads-error-${lead.id}`}>{error}</Text> : null}

      <Text style={styles.label}>Outreach draft (brand voice, review only)</Text>
      <Button title={draft ? 'Write a fresh draft' : 'Draft outreach'} size="small" onPress={draftNow} testID={`biz-leads-draft-${lead.id}`} />
      {draft ? (
        <>
          <TextInput
            value={draft} onChangeText={setDraft} multiline style={[styles.input, styles.multi]}
            accessibilityLabel={`Outreach draft for ${lead.title}`} testID={`biz-leads-draft-text-${lead.id}`}
          />
          <View style={styles.row}>
            <Button title="Save draft" size="small" variant="outline" onPress={saveDraft} testID={`biz-leads-save-draft-${lead.id}`} />
            <Button title="Copy" size="small" variant="outline" onPress={copyDraft} testID={`biz-leads-copy-${lead.id}`} />
          </View>
        </>
      ) : null}
      {note ? <Text style={styles.hint} testID={`biz-leads-note-${lead.id}`}>{note}</Text> : null}
    </View>
  );
};

const WeeklyReview: React.FC<{ projectId?: string }> = ({ projectId }) => {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const leads = useLeads((s) => s.byProject[projectId || 'device']) ?? EMPTY_LEADS;
  const clients = usePractice((s) => s.getWorkspace(projectId).clients);
  const prospects = useOutreach((s) => s.byProject[projectId || 'device']) ?? EMPTY_PROSPECTS;
  const [extras, setExtras] = useState({ replies: '', meetings: '', signed: '', revenue: '' });
  const metrics = useMemo<WeeklyMetrics>(() => {
    const num = (v: string): number | undefined => { const n = Number(v.replace(/[$,%\s,]/g, '')); return v.trim() && Number.isFinite(n) && n >= 0 ? n : undefined; };
    const out: WeeklyMetrics = {};
    const r = num(extras.replies); if (r !== undefined) out.replies = r;
    const m = num(extras.meetings); if (m !== undefined) out.meetings = m;
    const s = num(extras.signed); if (s !== undefined) out.signedWork = s;
    const rev = num(extras.revenue); if (rev !== undefined) out.revenueCents = Math.round(rev * 100);
    return out;
  }, [extras]);
  const review = useMemo(
    () => weeklyPipelineReview({ leads, clients, prospects, metrics, now: Date.now() }),
    [leads, clients, prospects, metrics],
  );
  const field = (key: keyof typeof extras, label: string) => (
    <TextInput
      value={extras[key]} onChangeText={(t) => setExtras((prev) => ({ ...prev, [key]: t }))} placeholder={label}
      placeholderTextColor={colors.textSecondary} keyboardType="decimal-pad" style={[styles.input, styles.grow]}
      accessibilityLabel={label} testID={`biz-leads-metric-${key}`}
    />
  );
  return (
    <View style={styles.panel} testID="biz-leads-weekly">
      <Text style={styles.sectionTitle}>Weekly pipeline review</Text>
      <Text style={styles.meta}>Counts come from saved records and numbers you enter. No forecast, no invented figures.</Text>
      {review.summaryLines.map((line) => <Text key={line} style={styles.text}>{line}</Text>)}
      {review.followUpsDue.length ? (
        <View testID="biz-leads-followups">
          <Text style={styles.label}>Follow-ups due</Text>
          {review.followUpsDue.slice(0, 8).map((f) => (
            <Text key={f.id} style={styles.text}>{`${f.name}: ${f.nextStep} (due ${f.dueDate}${f.owner ? `, ${f.owner}` : ''})`}</Text>
          ))}
        </View>
      ) : null}
      <Text style={styles.label}>Add numbers from other channels this week (optional)</Text>
      <View style={styles.row}>
        {field('replies', 'Replies')}
        {field('meetings', 'Meetings')}
      </View>
      <View style={styles.row}>
        {field('signed', 'Signed work')}
        {field('revenue', 'Revenue')}
      </View>
      {review.dataGaps.length ? <Text style={styles.meta}>{`Not entered yet: ${review.dataGaps.join(' ')}`}</Text> : null}
    </View>
  );
};

const QueueSearch: React.FC<{ projectId?: string }> = ({ projectId }) => {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const [query, setQuery] = useState(() => defaultLeadQuery('clients', projectId));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const search = async () => {
    const text = query.trim() || defaultLeadQuery('clients', projectId);
    if (!text) { setMessage('Add your ideal clients or services in the Business Profile first, or type words to search for.'); return; }
    setBusy(true); setMessage('');
    try {
      const result = await runLeadSearch({ query: text, kind: 'clients', projectId });
      const skipped = result.duplicates?.length ? ` ${result.duplicates.length} already in your records were skipped.` : '';
      setMessage(result.found.length
        ? `Found ${result.found.length} public leads (${result.fresh.length} new).${skipped} Nothing was sent.`
        : 'No public posts matched. Try other words or a Craigslist area in the Find clients tab.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'The search could not run.');
    } finally { setBusy(false); }
  };
  return (
    <View style={styles.box}>
      <Text style={styles.label}>Search public posts for clients</Text>
      <Text style={styles.meta}>Uses your saved Business Profile for the words and for fit scoring. Public pages only; no login and no private groups.</Text>
      <TextInput
        value={query} onChangeText={setQuery} style={styles.input} accessibilityLabel="Lead search words"
        placeholder="Who you help or the service to search for" placeholderTextColor={colors.textSecondary} testID="biz-leads-query"
      />
      <Button title={busy ? 'Searching…' : 'Search public posts'} onPress={() => { void search(); }} disabled={busy} testID="biz-leads-search" />
      {message ? <Text style={styles.hint} testID="biz-leads-search-message">{message}</Text> : null}
    </View>
  );
};

/** Stage filter, remembered for next time, and the shown leads as CSV. */
const QueueFilter: React.FC<{ projectId?: string; leads: StoredLead[] }> = ({ projectId, leads }) => {
  const styles = useThemedStyles(createStyles);
  const key = projectId || 'device';
  const stage = useBusinessDrafts((s) => s.leadStage[key]) ?? 'all';
  const [copied, setCopied] = useState('');
  const copy = () => {
    const rows = leads.filter((l) => stage === 'all' || (l.queueStatus ?? 'new') === stage);
    const head = ['title', 'source_url', 'found', 'fit', 'stage', 'next_step', 'due', 'owner'];
    const body = rows.map((l) => [l.title, l.url, dayText(l.foundAt), l.fitConfidence === undefined ? '' : String(Math.round(l.fitConfidence * 100)), queueStatusLabel(l.queueStatus), l.nextStep, l.nextStepDue, l.owner]);
    Clipboard.setString([head, ...body].map((row) => row.map(csvEscapeCell).join(',')).join('\r\n'));
    setCopied(`${rows.length} ${rows.length === 1 ? 'lead' : 'leads'} copied as CSV.`);
  };
  if (!leads.length) return null;
  return (
    <View style={styles.box}>
      <View style={styles.chips}>
        {[{ id: 'all', label: 'All' }, ...LEAD_QUEUE_STATUSES].map((s) => (
          <TouchableOpacity key={s.id} onPress={() => useBusinessDrafts.getState().setLeadStage(key, s.id)} accessibilityRole="button" accessibilityState={{ selected: stage === s.id }} style={[styles.chip, stage === s.id && styles.chipOn]} testID={`biz-leads-filter-${s.id}`}>
            <Text style={stage === s.id ? styles.chipTextOn : styles.chipText}>{s.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <Button title="Copy these as CSV" size="small" variant="ghost" onPress={copy} testID="biz-leads-csv" />
      {copied ? <Text style={styles.hint}>{copied}</Text> : null}
    </View>
  );
};

/** The Lead queue tab body. `projectId` scopes leads, clients, prospects and the Business Profile. */
export const LeadQueueTab: React.FC<{ projectId?: string }> = ({ projectId }) => {
  const styles = useThemedStyles(createStyles);
  const profile = useBusinessProfile(projectId ?? '');
  const leads = useLeads((s) => s.byProject[projectId || 'device']) ?? EMPTY_LEADS;
  const shown = useMemo(() => leads.filter((l) => l.status !== 'dismissed' || l.queueStatus === 'signed'), [leads]);
  const stage = useBusinessDrafts((s) => s.leadStage[projectId || 'device']) ?? 'all';
  return (
    <View style={styles.box} testID="biz-leads">
      <Text style={styles.meta}>
        Evidence-backed candidates from public sources. Review the evidence and fit, set the next step, and draft outreach in your brand voice. Nothing is sent automatically, and nothing joins groups or bypasses access controls.
      </Text>
      <QueueSearch projectId={projectId} />
      <WeeklyReview projectId={projectId} />
      <Text style={styles.sectionTitle}>{`Lead queue (${shown.length})`}</Text>
      <QueueFilter projectId={projectId} leads={shown} />
      {shown.length === 0 ? (
        <Text style={styles.meta} testID="biz-leads-empty">
          No leads yet. Run a public search above or in the Find clients tab; candidates appear here with their source, evidence and fit for review.
        </Text>
      ) : null}
      {shown.filter((l) => stage === 'all' || (l.queueStatus ?? 'new') === stage).map((lead) => <LeadCard key={lead.id} lead={lead} projectId={projectId} profile={profile} />)}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  box: { gap: SPACING.md },
  panel: { gap: SPACING.xs, padding: SPACING.md, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  card: { gap: SPACING.xs, padding: SPACING.md, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, flexWrap: 'wrap' as const, gap: SPACING.sm },
  grow: { flex: 1, minWidth: 120 },
  owner: { width: 110 },
  label: { ...TYPOGRAPHY.label, color: colors.textMuted, marginTop: SPACING.sm },
  sectionTitle: { ...TYPOGRAPHY.h3, color: colors.text, marginTop: SPACING.sm },
  name: { ...TYPOGRAPHY.body, color: colors.text },
  text: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  hint: { ...TYPOGRAPHY.meta, color: colors.primary },
  quote: { ...TYPOGRAPHY.meta, color: colors.textSecondary, fontStyle: 'italic' as const },
  source: { ...TYPOGRAPHY.meta, color: colors.primary },
  error: { ...TYPOGRAPHY.bodySmall, color: colors.error },
  badges: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  badge: { ...TYPOGRAPHY.meta, color: colors.textSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: SPACING.sm, paddingVertical: 2 },
  warnBadge: { ...TYPOGRAPHY.meta, color: colors.error, borderWidth: 1, borderColor: colors.error, borderRadius: 999, paddingHorizontal: SPACING.sm, paddingVertical: 2 },
  okBadge: { ...TYPOGRAPHY.meta, color: colors.primary, borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: SPACING.sm, paddingVertical: 2 },
  chips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  chip: { paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, borderRadius: 16, borderWidth: 1, borderColor: colors.border },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  chipTextOn: { ...TYPOGRAPHY.bodySmall, color: colors.background },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm },
  multi: { minHeight: 120, textAlignVertical: 'top' as const },
});

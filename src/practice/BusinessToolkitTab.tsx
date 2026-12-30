/**
 * Small-business toolkit for one Business project: repurpose an approved post, build a campaign/UTM link,
 * view the pipeline and follow-ups, make a monthly snapshot from entered numbers, fill client templates from
 * the saved Business Profile, and review a campaign against entered metrics. Text and copies only: nothing is
 * posted or sent, and no metric, price or claim is invented.
 */
import React, { useMemo, useState } from 'react';
import { Clipboard, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useThemedStyles } from '../theme/useThemedStyles';
import { useTheme, type ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { useBusinessProfile, type BusinessProfile } from '../business/businessProfile';
import { REPURPOSE_PLATFORMS, repurposeContent, type RepurposeResult } from '../business/repurpose';
import { buildMonthlySnapshot, buildUtmUrl } from '../business/utmBuilder';
import { CLIENT_TEMPLATES, renderClientTemplate, type ClientTemplateKind } from '../business/clientTemplates';
import { reviewCampaign, type CampaignMetricInput, type CampaignReviewResult, type CampaignRowLike } from '../business/campaignReview';
import { buildPipelineView } from '../business/leadPipeline';
import { useLeads } from '../leads/leadStore';
import { usePractice } from './practiceStore';
import { useOutreach } from '../outreach/outreachStore';
import type { Prospect } from '../outreach/outreach';

const clean = (v: string): string => v.trim();
const numOrUndefined = (v: string): number | undefined => {
  const text = v.replace(/[$,\s]/g, '');
  if (!text) return undefined;
  const n = Number(text);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};
const messageOf = (error: unknown): string => (error instanceof Error ? error.message : 'Something went wrong. Try again.');
import { CalculatorsSection } from './CalculatorsSection';

const RepurposeSection: React.FC<{ profile: BusinessProfile }> = ({ profile }) => {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const [source, setSource] = useState('');
  const [claimSource, setClaimSource] = useState('');
  const [result, setResult] = useState<RepurposeResult | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const run = () => {
    try {
      setResult(repurposeContent({ source, claimSource, profile }));
      setError('');
      setCopied('');
    } catch (e) { setError(messageOf(e)); setResult(null); }
  };
  return (
    <View style={styles.panel} testID="biz-toolkit-repurpose">
      <Text style={styles.heading}>Repurpose an approved post</Text>
      <Text style={styles.meta}>Turn one approved post into platform-specific variants. Every variant keeps the original claim and source. Nothing is posted.</Text>
      <TextInput
        value={source} onChangeText={setSource} multiline placeholder="Paste the approved post here" placeholderTextColor={colors.textSecondary}
        style={[styles.input, styles.multi]} accessibilityLabel="Approved post" testID="biz-toolkit-repurpose-source"
      />
      <TextInput
        value={claimSource} onChangeText={setClaimSource} placeholder="Where the claim came from (link or 'our own service description')"
        placeholderTextColor={colors.textSecondary} style={styles.input} accessibilityLabel="Claim source" testID="biz-toolkit-repurpose-claim-source"
      />
      <Button title="Make variants" size="small" onPress={run} testID="biz-toolkit-repurpose-run" />
      {error ? <Text style={styles.error} testID="biz-toolkit-repurpose-error">{error}</Text> : null}
      {result ? (
        <>
          <Text style={styles.hint} testID="biz-toolkit-repurpose-claim">{`Claim kept: ${result.sourceOrClaim}`}</Text>
          {result.variants.map((variant) => (
            <View key={variant.platform} style={styles.card} testID={`biz-toolkit-variant-${variant.platform}`}>
              <Text style={styles.name}>{variant.label}</Text>
              <Text style={styles.output} selectable>{variant.text}</Text>
              <Text style={styles.meta}>{`Source or claim: ${variant.sourceOrClaim}`}</Text>
              <Text style={styles.meta}>{variant.notes}</Text>
              <Button title="Copy" size="small" variant="outline" onPress={() => { Clipboard.setString(variant.text); setCopied(variant.platform); }} testID={`biz-toolkit-repurpose-copy-${variant.platform}`} />
            </View>
          ))}
          {copied ? <Text style={styles.hint}>{`Copied ${REPURPOSE_PLATFORMS.find((p) => p.id === copied)?.label ?? copied}. Review it and post it yourself.`}</Text> : null}
          <Text style={styles.meta}>{result.boundary}</Text>
        </>
      ) : null}
    </View>
  );
};

const UtmSection: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const [baseUrl, setBaseUrl] = useState('https://');
  const [source, setSource] = useState('');
  const [medium, setMedium] = useState('');
  const [campaign, setCampaign] = useState('');
  const [link, setLink] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const build = () => {
    try {
      const result = buildUtmUrl({ baseUrl, source, medium, campaign });
      setLink(result.url); setError(''); setNote('');
    } catch (e) { setError(messageOf(e)); setLink(''); }
  };
  const field = (f: { label: string; value: string; set: (t: string) => void; id: string; placeholder: string }) => (
    <TextInput
      value={f.value} onChangeText={f.set} placeholder={f.placeholder} placeholderTextColor={colors.textSecondary}
      style={[styles.input, styles.grow]} accessibilityLabel={f.label} testID={f.id}
    />
  );
  return (
    <View style={styles.panel} testID="biz-toolkit-utm">
      <Text style={styles.heading}>Campaign link (UTM)</Text>
      <Text style={styles.meta}>Tag a page address so your own analytics show where visits came from. Nothing is published.</Text>
      {field({ label: 'Page address', value: baseUrl, set: setBaseUrl, id: 'biz-toolkit-utm-url', placeholder: 'https://example.com/offer' })}
      <View style={styles.row}>
        {field({ label: 'Campaign source', value: source, set: setSource, id: 'biz-toolkit-utm-source', placeholder: 'source, e.g. instagram' })}
        {field({ label: 'Campaign medium', value: medium, set: setMedium, id: 'biz-toolkit-utm-medium', placeholder: 'medium, e.g. social' })}
      </View>
      {field({ label: 'Campaign name', value: campaign, set: setCampaign, id: 'biz-toolkit-utm-campaign', placeholder: 'campaign, e.g. spring-checkin' })}
      <Button title="Build campaign link" size="small" onPress={build} testID="biz-toolkit-utm-build" />
      {error ? <Text style={styles.error} testID="biz-toolkit-utm-error">{error}</Text> : null}
      {link ? (
        <>
          <Text style={styles.output} selectable testID="biz-toolkit-utm-result">{link}</Text>
          <Button title="Copy link" size="small" variant="outline" onPress={() => { Clipboard.setString(link); setNote('Link copied. Paste it into your post, email or ad yourself.'); }} testID="biz-toolkit-utm-copy" />
        </>
      ) : null}
      {note ? <Text style={styles.hint}>{note}</Text> : null}
    </View>
  );
};

const EMPTY_PROSPECTS: Prospect[] = [];

const PipelineSection: React.FC<{ projectId?: string }> = ({ projectId }) => {
  const styles = useThemedStyles(createStyles);
  const leads = useLeads((s) => s.byProject[projectId || 'device']) ?? [];
  const clients = usePractice((s) => s.getWorkspace(projectId).clients);
  const prospects = useOutreach((s) => s.byProject[projectId || 'device']) ?? EMPTY_PROSPECTS;
  const rows = useMemo(() => buildPipelineView({ leads, clients, prospects }).slice(0, 12), [leads, clients, prospects]);
  return (
    <View style={styles.panel} testID="biz-toolkit-pipeline">
      <Text style={styles.heading}>Pipeline and follow-ups</Text>
      <Text style={styles.meta}>Leads, clients and prospects with stage, owner, last contact, next step and due date. Soonest due first.</Text>
      {rows.length === 0 ? <Text style={styles.meta} testID="biz-toolkit-pipeline-empty">No leads, clients or prospects yet.</Text> : null}
      {rows.map((r) => (
        <View key={`${r.source}-${r.id}`} style={styles.card} testID={`biz-toolkit-pipeline-row-${r.source}-${r.id}`}>
          <Text style={styles.name}>{r.name}</Text>
          <Text style={styles.meta}>{`${r.stage}${r.owner ? ` · owner ${r.owner}` : ''}${r.lastContactAt ? ` · last contact ${new Date(r.lastContactAt).toISOString().slice(0, 10)}` : ''}`}</Text>
          {r.nextStep ? <Text style={styles.text}>{`Next: ${r.nextStep}${r.dueDate ? ` (due ${r.dueDate})` : ''}`}</Text> : null}
        </View>
      ))}
    </View>
  );
};

const SnapshotSection: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const now = new Date();
  const [month, setMonth] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
  const [fields, setFields] = useState({ leads: '', meetings: '', signed: '', revenue: '', adSpend: '' });
  const [lines, setLines] = useState<string[]>([]);
  const [error, setError] = useState('');
  const build = () => {
    try {
      const snapshot = buildMonthlySnapshot({
        month, leads: numOrUndefined(fields.leads), meetings: numOrUndefined(fields.meetings), signedWork: numOrUndefined(fields.signed),
        revenueCents: numOrUndefined(fields.revenue) !== undefined ? Math.round(numOrUndefined(fields.revenue)! * 100) : undefined,
        adSpendCents: numOrUndefined(fields.adSpend) !== undefined ? Math.round(numOrUndefined(fields.adSpend)! * 100) : undefined,
      });
      setLines(snapshot.lines); setError('');
    } catch (e) { setError(messageOf(e)); setLines([]); }
  };
  const field = (key: keyof typeof fields, label: string, placeholder: string) => (
    <TextInput
      value={fields[key]} onChangeText={(t) => setFields((prev) => ({ ...prev, [key]: t }))} placeholder={placeholder}
      placeholderTextColor={colors.textSecondary} keyboardType="decimal-pad" style={[styles.input, styles.grow]}
      accessibilityLabel={label} testID={`biz-toolkit-snapshot-${key}`}
    />
  );
  return (
    <View style={styles.panel} testID="biz-toolkit-snapshot">
      <Text style={styles.heading}>Monthly snapshot</Text>
      <Text style={styles.meta}>Totals only from numbers you enter. Missing fields stay blank; no rate is guessed.</Text>
      <TextInput
        value={month} onChangeText={setMonth} placeholder="YYYY-MM" placeholderTextColor={colors.textSecondary}
        style={styles.input} accessibilityLabel="Month" testID="biz-toolkit-snapshot-month"
      />
      <View style={styles.row}>
        {field('leads', 'Leads', 'Leads')}
        {field('meetings', 'Meetings', 'Meetings')}
      </View>
      <View style={styles.row}>
        {field('signed', 'Signed work', 'Signed work')}
        {field('revenue', 'Revenue', 'Revenue')}
      </View>
      {field('adSpend', 'Ad spend', 'Ad spend')}
      <Button title="Make snapshot" size="small" onPress={build} testID="biz-toolkit-snapshot-build" />
      {error ? <Text style={styles.error} testID="biz-toolkit-snapshot-error">{error}</Text> : null}
      {lines.length ? <View testID="biz-toolkit-snapshot-result">{lines.map((line) => <Text key={line} style={styles.text}>{line}</Text>)}</View> : null}
    </View>
  );
};

const TemplatesSection: React.FC<{ profile: BusinessProfile }> = ({ profile }) => {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const [kind, setKind] = useState<ClientTemplateKind>('proposal');
  const [client, setClient] = useState('');
  const [date, setDate] = useState('');
  const [output, setOutput] = useState('');
  const [note, setNote] = useState('');
  const run = () => {
    setOutput(renderClientTemplate({ kind, clientName: client, date, profile }));
    setNote('');
  };
  return (
    <View style={styles.panel} testID="biz-toolkit-templates">
      <Text style={styles.heading}>Client templates</Text>
      <Text style={styles.meta}>Proposal, discovery call, onboarding and check-in notes filled from your saved Business Profile. Unknown details stay in [brackets]; nothing is sent.</Text>
      <View style={styles.chipRow}>
        {CLIENT_TEMPLATES.map((t) => (
          <TouchableOpacity
            key={t.id} onPress={() => setKind(t.id)} accessibilityRole="button" accessibilityState={{ selected: kind === t.id }}
            style={[styles.chip, kind === t.id && styles.chipOn]} testID={`biz-toolkit-template-${t.id}`}
          >
            <Text style={kind === t.id ? styles.chipTextOn : styles.chipText}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={styles.row}>
        <TextInput
          value={client} onChangeText={setClient} placeholder="Client name" placeholderTextColor={colors.textSecondary}
          style={[styles.input, styles.grow]} accessibilityLabel="Client name" testID="biz-toolkit-template-client"
        />
        <TextInput
          value={date} onChangeText={setDate} placeholder="Date" placeholderTextColor={colors.textSecondary}
          style={[styles.input, styles.grow]} accessibilityLabel="Document date" testID="biz-toolkit-template-date"
        />
      </View>
      <Button title="Make template" size="small" onPress={run} testID="biz-toolkit-template-run" />
      {output ? (
        <>
          <TextInput
            value={output} onChangeText={setOutput} multiline style={[styles.input, styles.multi]}
            accessibilityLabel="Client document" testID="biz-toolkit-template-output"
          />
          <Button title="Copy template" size="small" variant="outline" onPress={() => { Clipboard.setString(output); setNote('Template copied. Review it, fill the brackets and send it yourself.'); }} testID="biz-toolkit-template-copy" />
        </>
      ) : null}
      {note ? <Text style={styles.hint}>{note}</Text> : null}
    </View>
  );
};

const CampaignReviewSection: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const [draft, setDraft] = useState({ platform: 'instagram', format: 'Reel', localTime: '7:00 AM', leads: '', reach: '' });
  const [rows, setRows] = useState<CampaignRowLike[]>([]);
  const [metrics, setMetrics] = useState<CampaignMetricInput[]>([]);
  const [result, setResult] = useState<CampaignReviewResult | null>(null);
  const [error, setError] = useState('');
  const addSlot = () => {
    if (!clean(draft.platform) || !clean(draft.format) || !clean(draft.localTime)) { setError('Give the platform, format and scheduled time for the slot.'); return; }
    setRows((prev) => [...prev, { platform: clean(draft.platform), format: clean(draft.format), localTime: clean(draft.localTime) }]);
    setMetrics((prev) => [...prev, {
      platform: clean(draft.platform), format: clean(draft.format), localTime: clean(draft.localTime),
      ...(numOrUndefined(draft.leads) !== undefined ? { leads: numOrUndefined(draft.leads) } : {}),
      ...(numOrUndefined(draft.reach) !== undefined ? { reach: numOrUndefined(draft.reach) } : {}),
    }]);
    setError(''); setResult(null);
  };
  const run = () => {
    if (!rows.length) { setError('Add at least one scheduled slot with your numbers first.'); return; }
    setResult(reviewCampaign({ rows, metrics })); setError('');
  };
  const field = (key: keyof typeof draft, label: string, placeholder: string) => (
    <TextInput
      value={draft[key]} onChangeText={(t) => setDraft((prev) => ({ ...prev, [key]: t }))} placeholder={placeholder}
      placeholderTextColor={colors.textSecondary} style={[styles.input, styles.grow]} accessibilityLabel={label}
      testID={`biz-toolkit-review-${key}`}
    />
  );
  return (
    <View style={styles.panel} testID="biz-toolkit-review">
      <Text style={styles.heading}>After-campaign review</Text>
      <Text style={styles.meta}>Compare a scheduled time and format with numbers you read from your own analytics. Suggestions are small tests, not promises of reach or leads.</Text>
      <View style={styles.row}>
        {field('platform', 'Platform', 'Platform')}
        {field('format', 'Format', 'Format')}
        {field('localTime', 'Scheduled time', 'Time')}
      </View>
      <View style={styles.row}>
        {field('leads', 'Leads from this post', 'Leads')}
        {field('reach', 'Reach from this post', 'Reach')}
      </View>
      <Button title="Add slot" size="small" variant="outline" onPress={addSlot} testID="biz-toolkit-review-add" />
      {rows.map((row, index) => (
        <Text key={`${row.platform}-${row.format}-${row.localTime}-${index}`} style={styles.meta}>
          {`Slot ${index + 1}: ${row.platform} ${row.format} at ${row.localTime}${metrics[index]?.leads !== undefined ? ` · ${metrics[index].leads} leads` : ''}${metrics[index]?.reach !== undefined ? ` · ${metrics[index].reach} reach` : ''}`}
        </Text>
      ))}
      <Button title="Review campaign" size="small" onPress={run} testID="biz-toolkit-review-run" />
      {error ? <Text style={styles.error} testID="biz-toolkit-review-error">{error}</Text> : null}
      {result ? (
        <View testID="biz-toolkit-review-result">
          {result.summary.map((line) => <Text key={line} style={styles.text}>{line}</Text>)}
          {result.rows.map((row, index) => (
            <Text key={`${row.platform}-${row.format}-${row.localTime}-${index}`} style={styles.text}>
              {`${index + 1}. ${row.platform} ${row.format} at ${row.localTime}: ${row.adjustment}`}
            </Text>
          ))}
          <Text style={styles.meta}>{result.disclaimer}</Text>
        </View>
      ) : null}
    </View>
  );
};

/** The Business toolkit tab body. `projectId` scopes the Business Profile, leads, clients and prospects. */
export const BusinessToolkitTab: React.FC<{ projectId?: string }> = ({ projectId }) => {
  const styles = useThemedStyles(createStyles);
  const profile = useBusinessProfile(projectId ?? '');
  return (
    <View style={styles.box} testID="biz-toolkit">
      <Text style={styles.meta}>Practical helpers for your business. They print and copy text only; nothing is posted or sent, and unknown facts stay in [brackets].</Text>
      <CalculatorsSection />
      <RepurposeSection profile={profile} />
      <UtmSection />
      <PipelineSection projectId={projectId} />
      <SnapshotSection />
      <TemplatesSection profile={profile} />
      <CampaignReviewSection />
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  box: { gap: SPACING.md },
  panel: { gap: SPACING.sm, padding: SPACING.md, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  card: { gap: SPACING.xs, padding: SPACING.sm, borderRadius: 8, borderWidth: 1, borderColor: colors.border },
  heading: { ...TYPOGRAPHY.h3, color: colors.text },
  name: { ...TYPOGRAPHY.body, color: colors.text },
  text: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  hint: { ...TYPOGRAPHY.meta, color: colors.primary },
  error: { ...TYPOGRAPHY.bodySmall, color: colors.error },
  output: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  row: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, alignItems: 'center' as const, gap: SPACING.sm },
  grow: { flex: 1, minWidth: 120 },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm },
  multi: { minHeight: 120, textAlignVertical: 'top' as const },
  chipRow: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  chip: { paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, borderRadius: 16, borderWidth: 1, borderColor: colors.border },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  chipTextOn: { ...TYPOGRAPHY.bodySmall, color: colors.background },
});

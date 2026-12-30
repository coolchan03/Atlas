/**
 * Social calendar planner for a Business project: choose the date range, cadence, platforms,
 * content pillars and objective (defaults come from the saved Business Profile), preview and edit
 * every row, copy/download a real UTF-8 CSV, save it to the project, and review results after the
 * campaign. Every posting window names its source, date, audience, region, time zone and basis.
 */
import React, { useMemo, useState } from 'react';
import { Clipboard, Text, TextInput, View } from 'react-native';
import RNFS from 'react-native-fs';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { getBusinessProfile, useBusinessProfile } from '../business/businessProfile';
import {
  afterCampaignReview, buildSocialCalendarRows, updateCalendarRow, type CampaignReviewResult,
  type SocialCalendarResult,
} from '../business/socialCalendar';
import { calendarRowsToCsv, type SocialCalendarRow } from '../business/socialCalendarCsv';
import { timingBasisLabel } from '../business/timingGuidance';
import { localTodayIso } from '../calendar/gregorian';
import { safeFileName, saveToPhone } from '../study/exportFiles';

export const CALENDAR_PROJECT_DOC_NAME = 'Social media calendar.csv';

interface PlannerFields {
  startDate: string; endDate: string; weeks: string; postsPerWeek: string; platforms: string;
  pillars: string; objective: string; audience: string; timezone: string; region: string; analytics: string;
}

function initialFields(projectId?: string): PlannerFields {
  const profile = getBusinessProfile(projectId);
  return {
    startDate: localTodayIso(), endDate: '', weeks: '4', postsPerWeek: '3',
    platforms: profile.platforms.join(', ') || 'instagram, facebook, linkedin', pillars: '',
    objective: profile.goals[0] ?? '', audience: profile.idealClients[0] ?? '',
    timezone: profile.timezone || 'local time (not set)', region: 'all', analytics: profile.analyticsNotes,
  };
}

import { keepInCalendar } from './keepInCalendar';
const Field: React.FC<{
  label: string; testID: string; value: string; onChange: (text: string) => void;
  placeholder?: string; multiline?: boolean; styles: ReturnType<typeof makeStyles>;
}> = ({ label, testID, value, onChange, placeholder, multiline, styles }) => (
  <View style={styles.field}>
    <Text style={styles.label}>{label}</Text>
    <TextInput
      value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={styles.placeholder.color}
      multiline={!!multiline} style={[styles.input, multiline && styles.multi]}
      accessibilityLabel={label} testID={testID}
    />
  </View>
);

const TimingBlock: React.FC<{ index: number; platform: string; timing: SocialCalendarResult['timing'][number]; styles: ReturnType<typeof makeStyles> }> = ({ index, platform, timing, styles }) => (
  <View style={styles.timing} testID={`biz-calendar-timing-${index}`}>
    <Text style={styles.timingHead}>{`${platform}: ${timingBasisLabel(timing)}`}</Text>
    <Text style={styles.meta}>{`Source: ${timing.source}. Published/updated: ${timing.publishedOrUpdated}. Audience: ${timing.audience}. Region: ${timing.region}. Time zone: ${timing.timezone}.`}</Text>
    <Text style={styles.meta}>{timing.note}</Text>
  </View>
);

const RowEditor: React.FC<{
  index: number; row: SocialCalendarRow; styles: ReturnType<typeof makeStyles>;
  onChange: (index: number, patch: Partial<SocialCalendarRow>) => void;
}> = ({ index, row, styles, onChange }) => (
  <View style={styles.rowCard} testID={`biz-calendar-row-${index}`}>
    <Text style={styles.rowHead}>{`${row.date} (${row.day}) · ${row.local_time} · ${row.timezone}`}</Text>
    <Text style={styles.meta}>{`${row.platform} · ${row.format} · ${row.content_pillar} · ${row.funnel_stage}`}</Text>
    <Text style={styles.label}>Hook</Text>
    <TextInput value={row.hook} onChangeText={(hook) => onChange(index, { hook })} style={styles.input} accessibilityLabel={`Hook for row ${index + 1}`} testID={`biz-calendar-hook-${index}`} />
    <Text style={styles.label}>Caption</Text>
    <TextInput value={row.caption} onChangeText={(caption) => onChange(index, { caption })} multiline style={[styles.input, styles.multi]} accessibilityLabel={`Caption for row ${index + 1}`} testID={`biz-calendar-caption-${index}`} />
    <Text style={styles.label}>Call to action</Text>
    <TextInput value={row.call_to_action} onChangeText={(call_to_action) => onChange(index, { call_to_action })} style={styles.input} accessibilityLabel={`Call to action for row ${index + 1}`} testID={`biz-calendar-cta-${index}`} />
    <Text style={styles.meta}>{`Visual: ${row.visual_prompt}`}</Text>
    <Text style={styles.meta}>{`Source and claim: ${row.source_or_claim}`}</Text>
    <View style={styles.twoCols}>
      <View style={styles.col}>
        <Text style={styles.label}>Status</Text>
        <TextInput value={row.status} onChangeText={(status) => onChange(index, { status })} style={styles.input} accessibilityLabel={`Status for row ${index + 1}`} testID={`biz-calendar-status-${index}`} />
      </View>
      <View style={styles.col}>
        <Text style={styles.label}>Results to review</Text>
        <TextInput value={row.results_to_review} onChangeText={(results_to_review) => onChange(index, { results_to_review })} style={styles.input} placeholder="Saves, clicks, replies" placeholderTextColor={styles.placeholder.color} accessibilityLabel={`Results for row ${index + 1}`} testID={`biz-calendar-results-${index}`} />
      </View>
    </View>
  </View>
);

const CalendarPlanner: React.FC<{ projectId?: string }> = ({ projectId }) => {
  const styles = useThemedStyles(makeStyles);
  const profile = useBusinessProfile(projectId);
  const [fields, setFields] = useState<PlannerFields>(() => initialFields(projectId));
  const [result, setResult] = useState<SocialCalendarResult | null>(null);
  const [rows, setRows] = useState<SocialCalendarRow[]>([]);
  const [review, setReview] = useState<CampaignReviewResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const csv = useMemo(() => calendarRowsToCsv(rows), [rows]);
  const set = (key: keyof PlannerFields, value: string) => { setFields((prev) => ({ ...prev, [key]: value })); setMessage(null); };

  const generate = () => {
    setError(null);
    try {
      const built = buildSocialCalendarRows({
        startDate: fields.startDate, endDate: fields.endDate.trim() || undefined, weeks: Number(fields.weeks) || 4,
        platforms: fields.platforms, postsPerWeek: Number(fields.postsPerWeek) || 3, pillars: fields.pillars,
        objective: fields.objective, audience: fields.audience, timezone: fields.timezone, region: fields.region,
        analytics: fields.analytics, profile,
      });
      setResult(built); setRows(built.rows); setReview(null);
      setMessage(`Built ${built.rows.length} editable rows from ${built.startDate} to ${built.endDate}. Edit any row, then copy, download or save the CSV.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not build the calendar. Check the dates and platforms.');
    }
  };

  const changeRow = (index: number, patch: Partial<SocialCalendarRow>) => {
    setRows((prev) => updateCalendarRow(prev, index, patch));
    setMessage(null);
  };

  const copyCsv = () => {
    try { Clipboard.setString(csv); setMessage(`Copied CSV with ${rows.length} rows and the exact header row.`); }
    catch { setError('Could not copy the CSV on this device.'); }
  };

  const downloadCsv = async () => {
    setBusy('download'); setError(null);
    try {
      const fileName = safeFileName(`social-calendar-${result?.startDate ?? 'plan'}`, 'csv');
      const utf8 = calendarRowsToCsv(rows, { bom: true });
      const saved = await saveToPhone(fileName, 'text/csv', async (path) => { await RNFS.writeFile(path, utf8, 'utf8'); });
      setMessage(saved ? `Saved ${saved} as UTF-8 CSV.` : 'Download canceled.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the CSV file.');
    } finally { setBusy(null); }
  };

  const saveToProject = async () => {
    if (!projectId) { setError('Open this tab from a Business project to save the CSV to it.'); return; }
    setBusy('save'); setError(null);
    try {
      const { ragService } = require('../services/rag') as typeof import('../services/rag');
      await ragService.saveProjectNote({ projectId, name: CALENDAR_PROJECT_DOC_NAME, text: calendarRowsToCsv(rows), mode: 'replace' });
      setMessage(`Saved the CSV to this project as "${CALENDAR_PROJECT_DOC_NAME}". Reopen it in project documents to edit or export it again.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the CSV to the project.');
    } finally { setBusy(null); }
  };

  return (
    <View style={styles.box} testID="biz-calendar">
      <Text style={styles.intro}>Plan a platform-specific social calendar. Saved Business Profile values fill the defaults; ask only for missing facts. Posting windows are benchmark starting points unless your own account analytics are given, and nothing is posted for you.</Text>
      <View style={styles.twoCols}>
        <View style={styles.col}><Field label="Start date" testID="biz-calendar-start" value={fields.startDate} onChange={(t) => set('startDate', t)} placeholder="YYYY-MM-DD" styles={styles} /></View>
        <View style={styles.col}><Field label="End date (optional)" testID="biz-calendar-end" value={fields.endDate} onChange={(t) => set('endDate', t)} placeholder="YYYY-MM-DD" styles={styles} /></View>
      </View>
      <View style={styles.twoCols}>
        <View style={styles.col}><Field label="Weeks (1-12)" testID="biz-calendar-weeks" value={fields.weeks} onChange={(t) => set('weeks', t)} placeholder="4" styles={styles} /></View>
        <View style={styles.col}><Field label="Posts per week" testID="biz-calendar-posts" value={fields.postsPerWeek} onChange={(t) => set('postsPerWeek', t)} placeholder="3" styles={styles} /></View>
      </View>
      <Field label="Platforms" testID="biz-calendar-platforms" value={fields.platforms} onChange={(t) => set('platforms', t)} placeholder="instagram, facebook, linkedin" styles={styles} />
      <Field label="Content pillars" testID="biz-calendar-pillars" value={fields.pillars} onChange={(t) => set('pillars', t)} placeholder="Tips, behind the scenes, offers" multiline styles={styles} />
      <Field label="Campaign objective" testID="biz-calendar-objective" value={fields.objective} onChange={(t) => set('objective', t)} placeholder="10 discovery calls" styles={styles} />
      <Field label="Audience" testID="biz-calendar-audience" value={fields.audience} onChange={(t) => set('audience', t)} placeholder="Who this calendar is for" styles={styles} />
      <View style={styles.twoCols}>
        <View style={styles.col}><Field label="Time zone" testID="biz-calendar-timezone" value={fields.timezone} onChange={(t) => set('timezone', t)} placeholder="America/Chicago" styles={styles} /></View>
        <View style={styles.col}><Field label="Holiday region" testID="biz-calendar-region" value={fields.region} onChange={(t) => set('region', t)} placeholder="all or US, UK..." styles={styles} /></View>
      </View>
      <Field label="Your account analytics (optional)" testID="biz-calendar-analytics" value={fields.analytics} onChange={(t) => set('analytics', t)} placeholder="Your best posting days, times, formats, numbers" multiline styles={styles} />
      <Button title="Build calendar" onPress={generate} testID="biz-calendar-generate" />
      {message ? <Text style={styles.ok} testID="biz-calendar-message">{message}</Text> : null}
      {error ? <Text style={styles.error} testID="biz-calendar-error">{error}</Text> : null}
      {result ? (
        <>
          <Text style={styles.section}>Timing guidance</Text>
          {result.timing.map((timing, i) => <TimingBlock key={result.platforms[i]} index={i} platform={result.platforms[i]} timing={timing} styles={styles} />)}
          {result.notes.map((note) => <Text key={note} style={styles.meta}>{note}</Text>)}
          <Text style={styles.section}>Export and edit</Text>
          <View style={styles.actions}>
            <Button title="Copy CSV" variant="outline" onPress={copyCsv} disabled={!rows.length} testID="biz-calendar-copy" />
            <Button title={busy === 'download' ? 'Saving…' : 'Download CSV'} variant="outline" onPress={() => { void downloadCsv(); }} disabled={!rows.length || busy !== null} testID="biz-calendar-download" />
            <Button title={busy === 'save' ? 'Saving…' : 'Save to project'} variant="outline" onPress={() => { void saveToProject(); }} disabled={!rows.length || busy !== null || !projectId} testID="biz-calendar-save" />
            <Button title="Put in business calendar" variant="outline" onPress={() => setMessage(keepInCalendar(rows, projectId))} disabled={!rows.length} testID="biz-calendar-keep" />
            <Button title="Review results" variant="outline" onPress={() => { setReview(afterCampaignReview(rows)); setMessage(null); }} disabled={!rows.length} testID="biz-calendar-review" />
          </View>
          <Text style={styles.label}>CSV preview (UTF-8, exact header row)</Text>
          <Text style={styles.csv} selectable numberOfLines={6} testID="biz-calendar-csv-preview">{csv}</Text>
          {review ? (
            <View style={styles.review} testID="biz-calendar-review-result">
              <Text style={styles.section}>After-campaign review ({review.reviewedRows} row{review.reviewedRows === 1 ? '' : 's'} with results)</Text>
              {review.suggestions.map((line, i) => <Text key={line} style={styles.text} testID={`biz-calendar-review-line-${i}`}>{`• ${line}`}</Text>)}
            </View>
          ) : null}
          <Text style={styles.section}>{`Editable preview (${rows.length} rows)`}</Text>
          {rows.map((row, i) => <RowEditor key={`${row.date}-${row.platform}-${i}`} index={i} row={row} styles={styles} onChange={changeRow} />)}
        </>
      ) : null}
    </View>
  );
};

/** Social calendar tab; keyed by project so switching projects starts with that profile's defaults. */
export const SocialCalendarTab: React.FC<{ projectId?: string }> = ({ projectId }) => (
  <CalendarPlanner key={projectId ?? 'none'} projectId={projectId} />
);

const makeStyles = (colors: ThemeColors) => ({
  box: { gap: SPACING.sm },
  intro: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary },
  twoCols: { flexDirection: 'row' as const, gap: SPACING.sm },
  col: { flex: 1, gap: 2 },
  field: { gap: 2 },
  label: { ...TYPOGRAPHY.label, color: colors.textMuted, marginTop: SPACING.xs },
  placeholder: { color: colors.textMuted },
  input: { ...TYPOGRAPHY.bodySmall, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm, backgroundColor: colors.surface },
  multi: { minHeight: 64, textAlignVertical: 'top' as const },
  section: { ...TYPOGRAPHY.h3, color: colors.text, marginTop: SPACING.sm },
  text: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  ok: { ...TYPOGRAPHY.bodySmall, color: colors.primary },
  error: { ...TYPOGRAPHY.bodySmall, color: colors.error },
  actions: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  timing: { gap: 2, padding: SPACING.sm, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  timingHead: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  csv: { ...TYPOGRAPHY.metaSmall, color: colors.textSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm, backgroundColor: colors.surface },
  review: { gap: 2, padding: SPACING.sm, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  rowCard: { gap: 2, padding: SPACING.sm, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  rowHead: { ...TYPOGRAPHY.bodySmall, color: colors.text },
});

/**
 * Application pipeline: states for every saved job, follow-up reminders, counts by source/title/resume version,
 * and honest response/interview rates for the last 90 days with sample size and unresolved items shown.
 */
import React from 'react';
import { Text, View } from 'react-native';
import { useThemedStyles } from '../theme/useThemedStyles';
import { useJobs } from './jobStore';
import { useJobAssistant } from './assistant/assistantStore';
import { createAssistantStyles } from './assistantUi';
import { summarizePipeline } from './assistant/pipelineProjection';
import { PIPELINE_STATES } from './assistant/pipeline';
import { localDay } from '../utils/localDay';

const dateOf = (at: number): string => localDay(at);
const countLines = (counts: Record<string, number>): string =>
  Object.entries(counts).map(([key, value]) => `${key}: ${value}`).join(' · ') || 'none';

export const JobPipelineCard: React.FC = () => {
  const styles = useThemedStyles(createAssistantStyles);
  const jobs = useJobs((s) => s.jobs);
  const submissions = useJobAssistant((s) => s.submissions);
  const applications = useJobAssistant((s) => s.applications);
  const summary = summarizePipeline({ jobs, submissions, applications }, Date.now());
  const stateLabel = (id: string): string => PIPELINE_STATES.find((item) => item.id === id)?.label ?? id;
  if (!jobs.length) return null;
  const stats = summary.stats;
  const rate = (value: number | null): string => (value === null ? 'rate unavailable' : `${Math.round(value * 100)}%`);
  return (
    <View style={styles.card} testID="job-pipeline">
      <Text style={styles.title}>Application pipeline</Text>
      <Text style={styles.hint}>States come from your saved jobs, saved application drafts and confirmed submissions. Rates use confirmed submissions only, in a defined date range.</Text>
      {summary.items.map((item) => (
        <Text key={item.id} style={styles.body} testID={`job-pipeline-item-${item.jobId}`}>
          {item.title} at {item.employer}: {stateLabel(item.state)} · source: {item.source} · resume version: {item.resumeVersion}
          {item.confirmationRef ? ` · confirmation ${item.confirmationRef}` : ''}
        </Text>
      ))}
      <Text style={styles.label}>Counts</Text>
      <Text style={styles.bodySecondary} testID="job-pipeline-counts">By source: {countLines(summary.counts.bySource)}. By title: {countLines(summary.counts.byTitle)}. By resume version: {countLines(summary.counts.byResumeVersion)}.</Text>
      <Text style={styles.label}>Follow-up reminders</Text>
      <Text style={styles.body} testID="job-pipeline-reminders">{summary.reminders.length ? summary.reminders.map((item) => item.text).join(' ') : 'No follow-up or reconciliation reminders are due.'}</Text>
      <Text style={styles.label}>Response and interview rates</Text>
      <Text style={styles.body} testID="job-pipeline-stats">
        {dateOf(summary.range.from)} to {dateOf(summary.range.to)}: {stats.sampleSize} confirmed submission{stats.sampleSize === 1 ? '' : 's'} (sample size). {stats.responses} response{stats.responses === 1 ? '' : 's'} ({rate(stats.responseRate)}), {stats.interviews} interview{stats.interviews === 1 ? '' : 's'} ({rate(stats.interviewRate)}), {stats.offers} offer{stats.offers === 1 ? '' : 's'}, {stats.unconfirmed} unconfirmed.
      </Text>
      <Text style={styles.hint} testID="job-pipeline-unresolved">
        Unresolved: {stats.unresolved.length ? stats.unresolved.map((item) => `${item.title} at ${item.employer} (${item.reason})`).join(' ') : 'none'}.
      </Text>
      <Text style={styles.hint} testID="job-pipeline-suggestions">{summary.suggestions.join(' ')}</Text>
    </View>
  );
};

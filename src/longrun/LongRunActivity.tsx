import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { longRunProgress, remainingDocumentMinutes } from './format';
import { budgetSummaryLine, latestMilestone } from './contextBudget';
import type { LongJob } from './types';
import { useLongRunDraft } from './liveDraft';

/** Shows measured progress and current execution, never invented reasoning. */
export function LongRunActivity({ job, compact = false }: { job: LongJob; compact?: boolean }) {
  const { colors } = useTheme();
  const draft = useLongRunDraft((s) => s.drafts[job.id]);
  const { total, completed, failed, remaining, closingRemaining } = longRunProgress(job);
  const eta = remainingDocumentMinutes(job);
  const milestone = latestMilestone(job);
  const budget = budgetSummaryLine(job);
  const percent = total ? Math.round(completed * 100 / total) : 0;
  const status = job.activity ?? (job.savedDraft ? 'Saved draft' : job.status === 'paused' ? 'Paused' : job.status === 'running' ? 'Preparing next step' : job.status === 'done' ? 'Finished' : 'Cancelled');
  return (
    <View style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text style={{ ...TYPOGRAPHY.bodySmall, color: colors.textSecondary }}>{`Long run: ${completed}/${total} documents processed`}</Text>
      <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: percent }} style={[styles.track, { backgroundColor: colors.border }]}>
        <View style={{ height: SPACING.xs, width: `${percent}%`, backgroundColor: colors.primary }} />
      </View>
      <Text testID="longrun-current-step" style={{ ...TYPOGRAPHY.bodySmall, color: colors.text }} numberOfLines={compact ? 1 : undefined}>{status}</Text>
      <Text testID="longrun-remaining" style={{ ...TYPOGRAPHY.bodySmall, color: colors.textSecondary }}>{`${remaining} documents remaining · ${closingRemaining} closing checks · ${failed} failed`}</Text>
      {eta !== null && <Text testID="longrun-eta" style={{ ...TYPOGRAPHY.bodySmall, color: colors.textMuted }}>{`Roughly ${eta} min of document work remaining (excludes final checks)`}</Text>}
      {!!milestone && <Text testID="longrun-milestone" style={{ ...TYPOGRAPHY.bodySmall, color: colors.textSecondary }} numberOfLines={compact ? 1 : 2}>{`Last milestone: ${milestone.label}`}</Text>}
      {!!budget && <Text testID="longrun-budget" style={{ ...TYPOGRAPHY.bodySmall, color: colors.textMuted }} numberOfLines={compact ? 2 : 4}>{budget}</Text>}
      {!!draft && <Text style={{ ...TYPOGRAPHY.bodySmall, color: colors.textMuted }}>Live draft (not checked yet)</Text>}
      {!!draft && <Text testID="longrun-live-draft" style={{ ...TYPOGRAPHY.bodySmall, color: colors.text }} numberOfLines={compact ? 2 : 5}>{draft}</Text>}
      {!compact && (job.activityLog ?? []).slice(-10).map((step, i) => <Text key={i} style={{ ...TYPOGRAPHY.bodySmall, color: colors.textMuted }}>{step}</Text>)}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { padding: SPACING.sm, gap: SPACING.xs, borderWidth: 1 },
  track: { height: SPACING.xs, overflow: 'hidden' },
});

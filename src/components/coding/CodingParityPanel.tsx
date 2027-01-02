import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { Button } from '../Button';
import type { WorktreeInfo } from '../../coding/parity/worktrees';
import type { ParallelRunSnapshot } from '../../coding/parity/parallelCoding';
import type { ReviewBundle } from '../../coding/parity/prReview';
import type { CiRunSummary } from '../../coding/parity/ciTriggers';
import type { SecurityGateReport } from '../../coding/parity/securityChecks';
import { boundText } from '../../coding/parity/util';

export interface CodingParityPanelProps {
  worktrees: WorktreeInfo[];
  run?: ParallelRunSnapshot | null;
  review?: ReviewBundle | null;
  ciRuns?: CiRunSummary[];
  security?: SecurityGateReport | null;
  error?: string;
  busy?: boolean;
  onRefresh?: () => void;
  onStopAll?: () => void;
  onRemoveWorktree?: (path: string) => void;
}

const ACTIVE_RUN_STATES = new Set(['queued', 'running', 'retrying']);

function SectionTitle({ title }: { title: string }) {
  const { colors } = useTheme();
  return <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>{title}</Text>;
}

function findingLine(finding: SecurityGateReport['findings'][number]): string {
  const lineSuffix = finding.line ? `:${finding.line}` : '';
  const place = finding.path ? ` at ${finding.path}${lineSuffix}` : '';
  return `${finding.severity.toUpperCase()} ${finding.rule}${place} — ${finding.message}`;
}

function runMeta(run: ParallelRunSnapshot['runs'][number]): string {
  const parts = [run.branch ?? 'no branch yet'];
  if (run.attempts > 1) parts.push(`attempt ${run.attempts}`);
  if (run.changedFiles.length) parts.push(`${run.changedFiles.length} file(s)`);
  return parts.join(' · ');
}

function WorktreeList({ worktrees, busy, onRemoveWorktree }: { worktrees: WorktreeInfo[]; busy?: boolean; onRemoveWorktree?: (path: string) => void }) {
  const { colors } = useTheme();
  if (!worktrees.length) {
    return <Text testID="coding-parity-worktrees-empty" style={[styles.note, { color: colors.textMuted }]}>No worktrees yet.</Text>;
  }
  return (
    <>
      {worktrees.map((worktree, index) => {
        const label = worktree.branch || (worktree.detached ? 'detached' : 'unknown branch');
        return (
          <View key={worktree.path} testID={`coding-parity-worktree-${index}`} style={[styles.row, { borderColor: colors.border }]}>
            <Text style={[styles.rowTitle, { color: colors.text }]}>{label}{worktree.isMain ? ' (main)' : ''}</Text>
            <Text style={[styles.meta, { color: colors.textMuted }]}>{worktree.path}</Text>
            {!worktree.isMain && onRemoveWorktree ? (
              <Button title="Remove worktree" size="small" variant="outline" disabled={busy}
                onPress={() => onRemoveWorktree(worktree.path)} testID={`coding-parity-remove-worktree-${index}`} />
            ) : null}
          </View>
        );
      })}
    </>
  );
}

function ParallelRuns({ run, busy, onStopAll }: { run?: ParallelRunSnapshot | null; busy?: boolean; onStopAll?: () => void }) {
  const { colors } = useTheme();
  if (!run) {
    return <Text testID="coding-parity-runs-empty" style={[styles.note, { color: colors.textMuted }]}>No parallel coding run yet.</Text>;
  }
  const activeCount = run.runs.filter((item) => ACTIVE_RUN_STATES.has(item.status)).length;
  const canStop = run.status === 'running' && activeCount > 0 && !!onStopAll;
  return (
    <>
      <Text testID="coding-parity-run-summary" style={[styles.meta, { color: colors.textSecondary }]}>
        {`${run.status} · ${activeCount} active of ${run.runs.length} agents · target ${run.targetBranch}`}
      </Text>
      {onStopAll ? (
        <Button title="Stop all agents" size="small" variant="danger" disabled={!canStop || busy}
          onPress={onStopAll} testID="coding-parity-stop-all" />
      ) : null}
      {run.runs.map((item) => (
        <View key={item.job.id} testID={`coding-parity-run-${item.job.id}`} style={[styles.row, { borderColor: colors.border }]}>
          <Text style={[styles.rowTitle, { color: colors.text }]}>{item.job.title} — {item.status}</Text>
          <Text style={[styles.meta, { color: colors.textMuted }]}>{runMeta(item)}</Text>
          {item.error ? <Text accessibilityRole="alert" style={[styles.meta, { color: colors.error }]}>{boundText(item.error, 240).text}</Text> : null}
          {item.tests ? (
            <Text style={[styles.meta, { color: item.tests.passed ? colors.primary : colors.error }]}>
              {`Tests: ${item.tests.passed ? 'passed' : 'failed'}`}
            </Text>
          ) : null}
        </View>
      ))}
    </>
  );
}

function ReviewSection({ review }: { review?: ReviewBundle | null }) {
  const { colors } = useTheme();
  if (!review) return <Text testID="coding-parity-review-empty" style={[styles.note, { color: colors.textMuted }]}>No pull request loaded.</Text>;
  return (
    <View testID="coding-parity-review" style={[styles.row, { borderColor: colors.border }]}>
      <Text style={[styles.rowTitle, { color: colors.text }]}>{review.title}</Text>
      <Text style={[styles.meta, { color: colors.textMuted }]}>
        {`${review.target.provider === 'github' ? 'GitHub' : 'GitLab'} ${review.target.projectPath}#${review.target.number} · risk ${review.risk}`}
      </Text>
      {review.checklist.map((item) => <Text key={item} style={[styles.meta, { color: colors.textSecondary }]}>• {item}</Text>)}
      {review.truncated ? <Text testID="coding-parity-review-truncated" style={[styles.meta, { color: colors.error }]}>This review is truncated; read the full diff before approving.</Text> : null}
      <Text style={[styles.meta, { color: colors.textSecondary }]}>{boundText(review.summary, 1_200).text}</Text>
    </View>
  );
}

function CiSection({ ciRuns }: { ciRuns?: CiRunSummary[] }) {
  const { colors } = useTheme();
  if (!ciRuns?.length) return <Text testID="coding-parity-ci-empty" style={[styles.note, { color: colors.textMuted }]}>No CI runs checked yet.</Text>;
  return (
    <>
      {ciRuns.map((run) => {
        const conclusion = run.conclusion ? ` (${run.conclusion})` : '';
        return (
          <View key={`${run.provider}-${run.id}`} testID={`coding-parity-ci-${run.id}`} style={[styles.row, { borderColor: colors.border }]}>
            <Text style={[styles.rowTitle, { color: colors.text }]}>{`${run.provider} ${run.id}: ${run.status}${conclusion}`}</Text>
            {run.ref ? <Text style={[styles.meta, { color: colors.textMuted }]}>{run.ref}</Text> : null}
          </View>
        );
      })}
    </>
  );
}

function SecuritySection({ security }: { security?: SecurityGateReport | null }) {
  const { colors } = useTheme();
  if (!security) return <Text testID="coding-parity-security-empty" style={[styles.note, { color: colors.textMuted }]}>No security check run yet.</Text>;
  return (
    <View testID="coding-parity-security" style={[styles.row, { borderColor: security.passed ? colors.border : colors.error }]}>
      <Text accessibilityRole="alert" style={[styles.rowTitle, { color: security.passed ? colors.primary : colors.error }]}>
        {security.passed ? 'Security check passed' : 'Security check blocked the merge'}
      </Text>
      <Text testID="coding-parity-security-summary" style={[styles.meta, { color: colors.textSecondary }]}>{security.summary}</Text>
      {security.blockedReasons.map((reason) => <Text key={reason} style={[styles.meta, { color: colors.error }]}>• {reason}</Text>)}
      {security.findings.slice(0, 10).map((finding) => (
        <Text key={finding.id} style={[styles.meta, { color: colors.textSecondary }]}>{findingLine(finding)}</Text>
      ))}
      {security.findings.length > 10 ? <Text style={[styles.meta, { color: colors.textMuted }]}>{`… and ${security.findings.length - 10} more findings.`}</Text> : null}
    </View>
  );
}

/** One accessible panel for coding parity results. It only shows passed-in state; it never invents a pass. */
export function CodingParityPanel({
  worktrees, run, review, ciRuns, security, error, busy = false, onRefresh, onStopAll, onRemoveWorktree,
}: CodingParityPanelProps) {
  const { colors } = useTheme();
  return (
    <View testID="coding-parity-panel" style={[styles.container, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.header}>
        <View style={styles.headingGroup}>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Coding parity</Text>
          <Text style={[styles.note, { color: colors.textSecondary }]}>Worktrees, parallel agents, review, CI and security checks in one place.</Text>
        </View>
        {onRefresh ? <Button title="Refresh" size="small" variant="outline" disabled={busy} onPress={onRefresh} testID="coding-parity-refresh" /> : null}
      </View>
      {busy ? <Text testID="coding-parity-busy" accessibilityLiveRegion="polite" style={[styles.note, { color: colors.textSecondary }]}>Working…</Text> : null}
      {!!error && <Text testID="coding-parity-error" accessibilityRole="alert" style={[styles.note, { color: colors.error }]}>{error}</Text>}
      <SectionTitle title="Worktrees" />
      <WorktreeList worktrees={worktrees} busy={busy} onRemoveWorktree={onRemoveWorktree} />
      <SectionTitle title="Parallel agents" />
      <ParallelRuns run={run} busy={busy} onStopAll={onStopAll} />
      <SectionTitle title="Pull request review" />
      <ReviewSection review={review} />
      <SectionTitle title="CI runs" />
      <CiSection ciRuns={ciRuns} />
      <SectionTitle title="Security check" />
      <SecuritySection security={security} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: SPACING.sm, padding: SPACING.md, borderWidth: 1, borderRadius: 12, alignSelf: 'stretch' },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.sm },
  headingGroup: { flex: 1 },
  title: { ...TYPOGRAPHY.h3 },
  note: { ...TYPOGRAPHY.bodySmall },
  sectionTitle: { ...TYPOGRAPHY.h3, marginTop: SPACING.sm },
  row: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm, gap: SPACING.xs },
  rowTitle: { ...TYPOGRAPHY.body },
  meta: { ...TYPOGRAPHY.bodySmall },
});


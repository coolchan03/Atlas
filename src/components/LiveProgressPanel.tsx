/**
 * What Atlas is doing right now, above the message box while it works: the step running now with its time, the steps
 * already done with a tick or a cross (and the reason when one did not work), short notes on how the work stands, the
 * checklist of a coding step, and the chat's written plan. Once the run ends, RunSummaryCard keeps a short summary.
 * The same component shows an overnight run or a Roundtable, given their key.
 */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useLiveProgress, summaryLine, tookText, phaseStuckHint, stepStuckHint, type LiveRun, type LiveStep } from '../services/progress/liveProgress';
import { StepProgressList } from '../workflows/StepProgressList';
import type { ProgressItem } from '../workflows/stepProgress';
import { usePlanStore } from '../plans/workPlan';
import { ShellyArt } from '../assistant/ShellyArt';
import { AgentStatusBadge } from './AgentStatusBadge';
import { statusFromPhase } from '../design/shellyStates';
import { useAppStore } from '../stores/appStore';

/** Finished lines kept in view while the run goes on; older ones fold into a count. */
const SHOWN = 4;

function usePlanItems(chatId: string | null | undefined): { goal: string; items: ProgressItem[] } | null {
  const p = usePlanStore((s) => (chatId ? s.plans[chatId] : undefined));
  if (!p?.steps.length) return null;
  const firstOpen = p.steps.findIndex((x) => !x.done);
  return { goal: p.goal, items: p.steps.map((x, i) => ({ label: x.text, state: x.done ? 'done' : i === firstOpen ? 'running' : 'waiting' })) };
}

const StepLine: React.FC<{ step: LiveStep; colors: any; now: number; showTiming: boolean }> = ({ step, colors, now, showTiming }) => {
  const icon = step.outcome === 'ok' ? 'check' : step.outcome === 'failed' ? 'x' : 'chevrons-right';
  const tone = step.outcome === 'failed' ? colors.error : step.outcome === 'ok' ? colors.primary : colors.textMuted;
  const detail = step.outcome === 'running' ? step.detail : '';
  const stuck = stepStuckHint(step, now);
  return (
    <View style={styles.row} testID={`live-step-${step.outcome}`}>
      {step.outcome === 'running' ? <ActivityIndicator size="small" color={colors.primary} /> : <Icon name={icon} size={13} color={tone} />}
      <View style={styles.grow}>
        <Text style={[styles.line, { color: step.outcome === 'note' ? colors.textSecondary : colors.text }, step.parent ? styles.inner : null]}>
          {step.text}{step.outcome === 'running' && showTiming ? ` · ${tookText(step, now)}` : ''}
        </Text>
        {!!detail && <Text style={[styles.why, { color: colors.textSecondary }]} numberOfLines={2} testID="live-step-detail">{detail}</Text>}
        {step.outcome === 'failed' && !!step.why && <Text style={[styles.why, { color: colors.error }]}>{step.why}</Text>}
        {!!stuck && <Text style={[styles.why, { color: colors.warning }]} testID="live-step-stuck">{stuck}</Text>}
      </View>
    </View>
  );
};

/** The plain status for an active run: derived from the running step or phase, never from a made-up percent. */
function runStatus(run: LiveRun, step?: LiveStep): { status: ReturnType<typeof statusFromPhase>; detail?: string } {
  const text = step?.text ?? run.phase ?? '';
  return {
    status: text.trim() ? statusFromPhase(text) : 'working',
    detail: step?.detail || run.detail,
  };
}

/** The live view of one run. Shows nothing when there is no run, or it ended. */
export const LiveProgressPanel: React.FC<{
  runKey: string | null | undefined; planChatId?: string | null; testID?: string;
  /** Show the "Reading your message" line before any step runs. Off where another line already times the reply. */
  phaseAlone?: boolean;
  /** Hide the status badge when the compact status strip above the composer already names the stage. */
  hideStatus?: boolean;
  /** False when a parent surface is the single live region for this status. */
  announce?: boolean;
  // eslint-disable-next-line complexity -- one panel renders the status, steps, checklist and plan together.
}> = ({ runKey, planChatId, testID = 'live-progress', phaseAlone = true, hideStatus = false, announce = true }) => {
  const { colors } = useTheme();
  const showTiming = !!useAppStore((s) => s.settings.showGenerationDetails);
  const run = useLiveProgress((s) => (runKey ? s.runs[runKey] : undefined));
  const plan = usePlanItems(planChatId === undefined ? runKey : planChatId);
  const [open, setOpen] = useState(false);
  const [, tick] = useState(0);
  const going = !!run && !run.endedAt;
  useEffect(() => {
    if (!going) return undefined;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [going]);
  if (!run || !going) return null;
  if (!phaseAlone && !run.steps.length && !run.checklist && !plan) return null;
  const now = Date.now();
  const running = run.steps.filter((s) => s.outcome === 'running');
  const finished = run.steps.filter((s) => s.outcome !== 'running');
  const shown = open ? finished : finished.slice(-SHOWN);
  const hidden = finished.length - shown.length;
  const phaseStuck = phaseStuckHint(run, now);
  const current = runStatus(run, running[0]);
  return (
    <View
      style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border }]}
      testID={testID}
      accessibilityLiveRegion={announce ? 'polite' : 'none'}
    >
      {!hideStatus && <AgentStatusBadge compact status={current.status} detail={current.detail} testID={`${testID}-status`} />}
      {hidden > 0 && (
        <TouchableOpacity onPress={() => setOpen(true)} accessibilityRole="button" testID={`${testID}-more`} accessibilityLabel={`Show all ${hidden} earlier steps`}>
          <Text style={[styles.why, { color: colors.primary }]}>{hidden} earlier {hidden === 1 ? 'step' : 'steps'}; show all</Text>
        </TouchableOpacity>
      )}
      {shown.map((s) => <StepLine key={s.id} step={s} colors={colors} now={now} showTiming={showTiming} />)}
      {running.map((s) => <StepLine key={s.id} step={s} colors={colors} now={now} showTiming={showTiming} />)}
      {!running.length && !!run.phase && (
        <>
          <View style={styles.row} testID={`${testID}-phase`}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={[styles.grow, styles.line, { color: colors.text }]}>
              {run.phase}{showTiming ? ` · ${tookText({ startedAt: run.steps[run.steps.length - 1]?.endedAt ?? run.startedAt }, now)}` : ''}
            </Text>
          </View>
          {!!run.detail && <Text style={[styles.why, { color: colors.textSecondary }]} testID={`${testID}-phase-detail`}>{run.detail}</Text>}
          {!!phaseStuck && <Text style={[styles.why, { color: colors.warning }]} testID={`${testID}-phase-stuck`}>{phaseStuck}</Text>}
        </>
      )}
      {!!run.checklist && (
        <View style={styles.block}>
          <Text style={[styles.title, { color: colors.textSecondary }]}>{run.checklist.title}</Text>
          <StepProgressList items={run.checklist.items} testID={`${testID}-checklist`} />
        </View>
      )}
      {!!plan && (
        <View style={styles.block}>
          <Text style={[styles.title, { color: colors.textSecondary }]}>
            Plan: {plan.items.filter((i) => i.state === 'done').length} of {plan.items.length} steps done
          </Text>
          <StepProgressList items={plan.items} testID={`${testID}-plan`} />
        </View>
      )}
    </View>
  );
};

/** What the last run did, once it ended: one line, opening to the failures, the files changed and what is left. */
export const RunSummaryCard: React.FC<{ runKey: string | null | undefined; testID?: string; onContinue?: () => void }> = ({ runKey, testID = 'run-summary', onContinue }) => {
  const { colors } = useTheme();
  const run: LiveRun | undefined = useLiveProgress((s) => (runKey ? s.runs[runKey] : undefined));
  const [open, setOpen] = useState(false);
  if (!run?.endedAt) return null;
  const line = summaryLine(run);
  if (!line) return null;
  const failed = run.steps.filter((s) => s.outcome === 'failed');
  const canContinue = !!onContinue && run.left.length > 0 && (failed.length > 0 || !!run.stopped);
  return (
    <View style={[styles.summary, { borderColor: colors.border }]} testID={testID}>
      <TouchableOpacity style={styles.row} onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} testID={`${testID}-toggle`} accessibilityLabel={`${open ? "Hide" : "Show"} run details: ${line}`}>
        {failed.length || run.stopped
          ? <ShellyArt size={24} variant="alert" decorative testID="shelly-alert-art" />
          : <ShellyArt size={24} variant="celebrate" testID="shelly-celebrate-art" />}
        <Text style={[styles.line, styles.grow, { color: colors.textSecondary }]}>{line}</Text>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={13} color={colors.textMuted} />
      </TouchableOpacity>
      {canContinue && (
        <TouchableOpacity style={styles.continueButton} onPress={onContinue} accessibilityRole="button" testID={`${testID}-continue`} accessibilityLabel="Continue with the next step">
          <Icon name="play" size={12} color={colors.primary} />
          <Text style={[styles.line, { color: colors.primary }]}>Continue with the next step</Text>
        </TouchableOpacity>
      )}
      {open && (
        <View style={styles.block} testID={`${testID}-details`}>
          {run.steps.map((s) => <StepLine key={s.id} step={s} colors={colors} now={Date.now()} showTiming={false} />)}
          {!!run.stopped && <Text style={[styles.why, { color: colors.error }]}>Stopped: {run.stopped}</Text>}
          {!!run.files.length && <Text style={[styles.line, { color: colors.text }]}>Files changed: {run.files.join(', ')}</Text>}
          {!!run.left.length && <Text style={[styles.line, { color: colors.text }]}>Left to do: {run.left.join('; ')}</Text>}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  panel: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, padding: SPACING.sm, marginHorizontal: SPACING.sm, marginBottom: SPACING.xs, gap: 4 },
  summary: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: SPACING.xs, marginHorizontal: SPACING.md, marginBottom: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.sm },
  grow: { flex: 1 },
  line: { ...TYPOGRAPHY.bodySmall },
  inner: { opacity: 0.9 },
  why: { ...TYPOGRAPHY.meta },
  title: { ...TYPOGRAPHY.meta, marginTop: 2 },
  block: { gap: 4, marginTop: 2 },
  continueButton: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
});

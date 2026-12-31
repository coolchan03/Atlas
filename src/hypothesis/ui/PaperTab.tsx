/** Paper test tab: opt-in daily schedule controls, manual forward predictions, scoring and the append-only ledger. */
import React, { useState } from 'react';
import { ScrollView, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../theme';
import { currentTarget } from '../../platform/featureSupport';
import { useHypothesisStore } from '../store';
import { localDateKey, paperSummary, describePaperOnly, type PaperScheduleState } from '../paperLedger';
import { isDateKey } from '../paperDates';
import { ActionButton, LabeledInput, Notice, formatNum, formatStamp } from './controls';
import { createHypothesisStyles } from './theme';
import { PaperTestPanel } from '../../windowsHost/PaperTestPanel';

const ExperimentChip: React.FC<{ id: string; title: string; active: boolean; onPick: () => void }> = ({ id, title, active, onPick }) => {
  const { colors } = useTheme();
  const styles = createHypothesisStyles(colors);
  return (
    <TouchableOpacity
      style={[styles.chip, active && styles.chipActive]}
      onPress={onPick}
      accessibilityRole="button"
      accessibilityLabel={`Paper test ${title}`}
      accessibilityState={{ selected: active }}
      testID={`hypothesis-paper-experiment-${id}`}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{title}</Text>
    </TouchableOpacity>
  );
};

function validTimeZone(timeZone: string): boolean {
  try {
    return Boolean(new Intl.DateTimeFormat('en-US', { timeZone }).resolvedOptions().timeZone);
  } catch {
    return false;
  }
}

function scheduleModeLine(schedule: PaperScheduleState, canSchedule: boolean): string {
  if (!schedule.enabled) return 'Daily paper test is off.';
  if (schedule.paused) return 'Paused by you. The schedule is kept but will not run.';
  if (canSchedule) return `On. Scheduled local time ${schedule.runAtLocal} (${schedule.timezone}).`;
  return `Schedule saved (${schedule.runAtLocal}, ${schedule.timezone}). This build does not run it in the background; use a manual paper run below.`;
}

/** Before there is an experiment: start one from the latest run, or go and make a run. */
const PaperEmpty: React.FC<{ onNeedRun?: () => void }> = ({ onNeedRun }) => {
  const { colors } = useTheme();
  const styles = createHypothesisStyles(colors);
  const latestRun = useHypothesisStore((s) => s.runs[0]);
  const startPaperExperiment = useHypothesisStore((s) => s.startPaperExperiment);
  const [error, setError] = useState('');
  const start = () => {
    const started = startPaperExperiment(latestRun.id);
    if (!started.ok) setError(started.error ?? 'The paper test could not start.');
  };
  return (
    <ScrollView contentContainerStyle={styles.content} testID="hypothesis-paper-tab">
      <Text style={styles.pageTitle}>Daily paper test</Text>
      <Text style={styles.small}>
        A paper test freezes a trained model, records its predictions, and scores them when the real values arrive.
        {latestRun ? ` Your latest run is "${latestRun.name}".` : ' It needs one finished test run first.'}
      </Text>
      <View style={styles.row}>
        {latestRun
          ? <ActionButton label="Start a paper test from the latest run" primary onPress={start} testID="hypothesis-paper-start" />
          : <ActionButton label="Go to Test" primary onPress={() => onNeedRun?.()} testID="hypothesis-paper-go-test" />}
      </View>
      <Notice text={error} tone="error" testID="hypothesis-paper-start-error" />
      {currentTarget() === 'windows' && <PaperTestPanel />}
    </ScrollView>
  );
};

export const PaperTab: React.FC<{ onNeedRun?: () => void }> = ({ onNeedRun }) => {
  const { colors } = useTheme();
  const styles = createHypothesisStyles(colors);
  const experiments = useHypothesisStore((s) => s.paperExperiments);
  const ledger = useHypothesisStore((s) => s.ledger);
  const schedule = useHypothesisStore((s) => s.schedule);
  const setSchedule = useHypothesisStore((s) => s.setSchedule);
  const setScheduleMode = useHypothesisStore((s) => s.setScheduleMode);
  const runManualPaper = useHypothesisStore((s) => s.runManualPaper);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [runDate, setRunDate] = useState(() => localDateKey(new Date(), useHypothesisStore.getState().schedule.timezone));
  const [observationsText, setObservationsText] = useState('');
  const [truthText, setTruthText] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [reasons, setReasons] = useState<string[]>([]);
  const experiment = experiments.find((item) => item.id === selectedId) ?? experiments[0];

  if (!experiment) return <PaperEmpty onNeedRun={onNeedRun} />;

  const summary = paperSummary({ ledger, dayKey: runDate, experimentId: experiment.id });
  const canSchedule = currentTarget() === 'windows';
  const timeFormatOk = /^([01]\d|2[0-3]):[0-5]\d$/.test(schedule.runAtLocal.trim());
  const timeZoneOk = validTimeZone(schedule.timezone);
  const scheduleLine = scheduleModeLine(schedule, canSchedule);
  const observationHeader = `date${experiment.availabilityColumn ? `,${experiment.availabilityColumn}` : ''},${experiment.features.join(',')}`;
  const truthHeader = `date${experiment.availabilityColumn ? `,${experiment.availabilityColumn}` : ''},${experiment.target}`;

  const onRunManual = (): void => {
    setError(''); setMessage(''); setReasons([]);
    if (!isDateKey(runDate.trim())) { setError('Run day must look like YYYY-MM-DD.'); return; }
    const result = runManualPaper({ experimentId: experiment.id, observationsText, truthText, runDateKey: runDate.trim() });
    if (!result.ok) { setError(result.message); setReasons(result.reasons); return; }
    setMessage(result.message);
    setReasons(result.reasons.slice(0, 6));
    setObservationsText('');
    setTruthText('');
  };

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" testID="hypothesis-paper-tab">
      <Text style={styles.pageTitle}>Daily paper test</Text>
      <View style={styles.banner} testID="hypothesis-paper-only">
        <Text style={styles.body}>{describePaperOnly()}</Text>
        <Text style={styles.small}>Ground truth is scored only after its availability date. Missing values stay open; nothing is invented. The ledger only adds entries; there is no edit or delete.</Text>
      </View>
      <View style={styles.row}>
        {experiments.map((item) => (
          <ExperimentChip key={item.id} id={item.id} title={`${item.title} (${item.frozenAt.slice(0, 10)})`} active={item.id === experiment.id} onPick={() => { setSelectedId(item.id); setMessage(''); setError(''); setReasons([]); }} />
        ))}
      </View>
      <View style={styles.card} testID="hypothesis-paper-experiment">
        <Text style={styles.sectionTitle}>Frozen model</Text>
        <Text style={styles.body}>{experiment.title}</Text>
        <Text style={styles.small}>{`Target ${experiment.target} | features ${experiment.features.join(', ')}`}</Text>
        <Text style={styles.small}>{`Frozen at ${formatStamp(experiment.frozenAt)} | training rows only | training MAE ${formatNum(experiment.trainingMae)} | training RMSE ${formatNum(experiment.trainingRmse)}`}</Text>
        <Text style={styles.small}>{`Naive baseline prediction ${formatNum(experiment.naiveBaseline)} | model ${experiment.frozen.kind}`}</Text>
      </View>
      {!canSchedule && <View style={styles.card} testID="hypothesis-paper-schedule">
        <Text style={styles.sectionTitle}>Once-per-day schedule (opt in)</Text>
        <Text style={styles.small}>Daily scheduled runs are built for Windows. On Android and web this screen shows history and runs manual evaluations; nothing runs in the background.</Text>
        <View style={styles.row}>
          <Text style={styles.body}>Opt in to daily paper test</Text>
          <Switch
            value={schedule.enabled}
            onValueChange={(value) => setScheduleMode(value ? 'on' : 'off')}
            trackColor={{ false: colors.border, true: `${colors.primary}80` }}
            thumbColor={schedule.enabled ? colors.primary : colors.textMuted}
            accessibilityLabel="Opt in to daily paper test"
            testID="hypothesis-paper-enabled"
          />
        </View>
        <Text style={styles.body} testID="hypothesis-paper-schedule-mode">{scheduleLine}</Text>
        {schedule.enabled && (
          <View style={styles.row}>
            <ActionButton label={schedule.paused ? 'Resume schedule' : 'Pause schedule'} onPress={() => setScheduleMode(schedule.paused ? 'on' : 'paused')} testID="hypothesis-paper-pause" />
            <ActionButton label="Stop schedule" onPress={() => setScheduleMode('off')} testID="hypothesis-paper-stop" />
          </View>
        )}
        <LabeledInput label="Time zone" hint="IANA name, for example America/New_York or UTC." value={schedule.timezone} onChangeText={(timezone) => setSchedule({ timezone })} testID="hypothesis-schedule-timezone" />
        {!timeZoneOk && <Notice text="Use an IANA time zone name such as UTC or America/New_York." tone="error" testID="hypothesis-schedule-timezone-error" />}
        <LabeledInput label="Local run time" hint="24-hour HH:MM in that time zone." value={schedule.runAtLocal} onChangeText={(runAtLocal) => setSchedule({ runAtLocal })} testID="hypothesis-schedule-time" />
        {!timeFormatOk && <Notice text="Use 24-hour HH:MM for the local run time, for example 09:00." tone="error" testID="hypothesis-schedule-time-error" />}
        <Text style={styles.small} testID="hypothesis-schedule-status">
          {schedule.lastRunDateKey ? `Last finished run: ${schedule.lastRunDateKey}${schedule.lastRunAt ? ` at ${formatStamp(schedule.lastRunAt)}` : ''}.` : 'No scheduled run has finished yet.'}
          {schedule.failures > 0 ? ` Failed ${schedule.failures} time${schedule.failures === 1 ? '' : 's'}${schedule.nextRetryAt ? `; next retry after ${schedule.nextRetryAt}` : ''}.` : ''}
          {schedule.lastError ? ` Last error: ${schedule.lastError}` : ''}
        </Text>
        <Text style={styles.muted}>Missed days catch up once at the next active time, not once per missed day. Offline runs back off and retry. Overlapping runs are skipped. Pause or stop takes effect at the next run.</Text>
      </View>}
      {canSchedule && <PaperTestPanel frozenExperiment={experiment as unknown as Record<string, unknown>} />}
      <LabeledInput label="Manual paper run day" hint="YYYY-MM-DD. Rows dated after this day, or released after it, are refused." value={runDate} onChangeText={setRunDate} testID="hypothesis-paper-run-date" />
      <LabeledInput label="New observations CSV" hint={`Needs columns: ${observationHeader}. Availability column is optional.`} value={observationsText} onChangeText={setObservationsText} multiline testID="hypothesis-paper-observations" />
      <LabeledInput label="Ground truth CSV (optional)" hint={`Needs columns: ${truthHeader}. Scores are added only when the availability date is on or before the run day.`} value={truthText} onChangeText={setTruthText} multiline testID="hypothesis-paper-truth" />
      <ActionButton label="Record predictions and score ledger" onPress={onRunManual} primary testID="hypothesis-paper-run" />
      <Notice text={error} tone="error" testID="hypothesis-paper-error" />
      <Notice text={message} tone="success" testID="hypothesis-paper-notice" />
      {reasons.map((reason, index) => <Text key={`${reason}-${index}`} style={styles.small} testID="hypothesis-paper-reason">{`- ${reason}`}</Text>)}
      <View style={styles.card} testID="hypothesis-paper-summary">
        <Text style={styles.sectionTitle}>Daily summary for {runDate}</Text>
        <Text style={styles.body}>{`Predictions ${summary.total} | settled ${summary.settled} | waiting ${summary.pending} | due by today ${summary.dueToday} | scored today ${summary.settledToday}`}</Text>
        {summary.settled > 0 ? (
          <>
            <Text style={styles.small}>{`Rolling error (MAE, last 20 settled) ${formatNum(summary.rollingMae)} | naive baseline ${formatNum(summary.baselineRollingMae)} | difference ${formatNum(summary.baselineDelta)}`}</Text>
            <Text style={styles.small}>{`Rolling RMSE ${formatNum(summary.rollingRmse)} | directional accuracy ${formatNum(summary.directionalAccuracy)}`}</Text>
          </>
        ) : (
          <Text style={styles.small}>No settled predictions yet. Add ground truth when it becomes available to score open rows.</Text>
        )}
        {summary.driftAlerts.map((alert) => <Text key={alert} style={styles.error} testID="hypothesis-paper-drift">{`Drift alert: ${alert}`}</Text>)}
      </View>
      <View style={styles.card} testID="hypothesis-paper-ledger">
        <Text style={styles.sectionTitle}>Append-only ledger</Text>
        {!summary.rows.length && <Text style={styles.small}>No predictions recorded yet for this experiment.</Text>}
        {summary.rows.slice(0, 30).map(({ prediction, score }) => (
          <View key={prediction.id} style={styles.tableRow} testID={`hypothesis-ledger-${prediction.dateKey}`}>
            <View style={styles.flexOne}>
              <Text style={styles.body}>{prediction.dateKey}</Text>
              <Text style={styles.small}>{`Predicted ${formatNum(prediction.predicted)} | naive ${formatNum(prediction.baselinePredicted)} | data as-of ${prediction.datasetAsOf}`}</Text>
              {score && <Text style={styles.small}>{`Actual ${formatNum(score.actual)} | error ${formatNum(score.error)} | ${score.directionHit ? 'direction right' : 'direction wrong'} | truth as-of ${score.groundTruthAsOf}`}</Text>}
            </View>
            <Text style={styles.small}>{score ? 'Settled' : 'Waiting'}</Text>
          </View>
        ))}
        {ledger.filter((event) => event.type === 'run').slice(-3).map((event) => (
          <Text key={event.id} style={styles.muted}>{event.type === 'run' ? `${event.dateKey}: ${event.message}` : ''}</Text>
        ))}
      </View>
    </ScrollView>
  );
};

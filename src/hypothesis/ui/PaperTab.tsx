/** Paper test tab: opt-in daily schedule controls, manual forward predictions, scoring and the append-only ledger. */
import React, { useState } from 'react';
import { ScrollView, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../theme';
import { useHypothesisStore } from '../store';
import { localDateKey, paperSummary, describePaperOnly } from '../paperLedger';
import { ActionButton, LabeledInput, Notice, formatNum } from './controls';
import { createHypothesisStyles } from './theme';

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

export const PaperTab: React.FC = () => {
  const { colors } = useTheme();
  const styles = createHypothesisStyles(colors);
  const experiments = useHypothesisStore((s) => s.paperExperiments);
  const ledger = useHypothesisStore((s) => s.ledger);
  const schedule = useHypothesisStore((s) => s.schedule);
  const setSchedule = useHypothesisStore((s) => s.setSchedule);
  const setScheduleMode = useHypothesisStore((s) => s.setScheduleMode);
  const runManualPaper = useHypothesisStore((s) => s.runManualPaper);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [runDate, setRunDate] = useState(() => localDateKey(new Date(), 'UTC'));
  const [observationsText, setObservationsText] = useState('');
  const [truthText, setTruthText] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [reasons, setReasons] = useState<string[]>([]);
  const experiment = experiments.find((item) => item.id === selectedId) ?? experiments[0];

  if (!experiment) {
    return (
      <ScrollView contentContainerStyle={styles.content} testID="hypothesis-paper-tab">
        <Text style={styles.pageTitle}>Daily paper test</Text>
        <Text style={styles.small}>
          Run a test first, open its report and press "Use for paper test". That freezes the trained model. You can
          then opt in to a once-per-day prediction with a later score when the ground truth is released.
        </Text>
      </ScrollView>
    );
  }

  const summary = paperSummary({ ledger, dayKey: runDate, experimentId: experiment.id });
  const observationHeader = `date${experiment.availabilityColumn ? `,${experiment.availabilityColumn}` : ''},${experiment.features.join(',')}`;
  const truthHeader = `date${experiment.availabilityColumn ? `,${experiment.availabilityColumn}` : ''},${experiment.target}`;

  const onRunManual = (): void => {
    setError(''); setMessage(''); setReasons([]);
    const result = runManualPaper({ experimentId: experiment.id, observationsText, truthText, runDateKey: runDate });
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
        <Text style={styles.small}>{`Frozen at ${experiment.frozenAt} | training rows only | training MAE ${formatNum(experiment.trainingMae)} | training RMSE ${formatNum(experiment.trainingRmse)}`}</Text>
        <Text style={styles.small}>{`Naive baseline prediction ${formatNum(experiment.naiveBaseline)} | model ${experiment.frozen.kind}`}</Text>
      </View>
      <View style={styles.card} testID="hypothesis-paper-schedule">
        <Text style={styles.sectionTitle}>Once-per-day schedule (opt in)</Text>
        <Text style={styles.small}>Daily scheduled runs are built for Windows. On Android and web this screen shows history and runs manual evaluations; nothing runs in the background.</Text>
        <View style={styles.row}>
          <Text style={styles.body}>Opt in to daily paper test</Text>
          <Switch
            value={schedule.enabled}
            onValueChange={(value) => setScheduleMode(value ? 'on' : 'off')}
            accessibilityLabel="Opt in to daily paper test"
            testID="hypothesis-paper-enabled"
          />
        </View>
        <Text style={styles.body}>
          {!schedule.enabled ? 'Daily paper test is off.' : schedule.paused ? 'Paused by you. The schedule is kept but will not run.' : `On. Scheduled local time ${schedule.runAtLocal} (${schedule.timezone}).`}
        </Text>
        {schedule.enabled && (
          <View style={styles.row}>
            <ActionButton label={schedule.paused ? 'Resume schedule' : 'Pause schedule'} onPress={() => setScheduleMode(schedule.paused ? 'on' : 'paused')} testID="hypothesis-paper-pause" />
            <ActionButton label="Stop schedule" onPress={() => setScheduleMode('off')} testID="hypothesis-paper-stop" />
          </View>
        )}
        <LabeledInput label="Time zone" hint="IANA name, for example America/New_York or UTC." value={schedule.timezone} onChangeText={(timezone) => setSchedule({ timezone })} testID="hypothesis-schedule-timezone" />
        <LabeledInput label="Local run time" hint="24-hour HH:MM in that time zone." value={schedule.runAtLocal} onChangeText={(runAtLocal) => setSchedule({ runAtLocal })} testID="hypothesis-schedule-time" />
        <Text style={styles.small} testID="hypothesis-schedule-status">
          {schedule.lastRunDateKey ? `Last finished run: ${schedule.lastRunDateKey}${schedule.lastRunAt ? ` at ${schedule.lastRunAt}` : ''}.` : 'No scheduled run has finished yet.'}
          {schedule.failures > 0 ? ` Failed ${schedule.failures} time${schedule.failures === 1 ? '' : 's'}${schedule.nextRetryAt ? `; next retry after ${schedule.nextRetryAt}` : ''}.` : ''}
          {schedule.lastError ? ` Last error: ${schedule.lastError}` : ''}
        </Text>
        <Text style={styles.muted}>Missed days catch up once at the next active time, not once per missed day. Offline runs back off and retry. Overlapping runs are skipped. Pause or stop takes effect at the next run.</Text>
      </View>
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

/** Report tab: read and edit a saved report, check reproducibility, export it, or freeze it as a paper test. */
import React, { useState } from 'react';
import { Alert, Clipboard, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../../theme';
import { ChartCard } from '../../components/ChartCard';
import { ExplainResults } from '../../components/ExplainResults';
import type { ChartSpec } from '../../study/chart';
import { useHypothesisStore, type SavedRun } from '../store';
import { evaluationToJson } from '../evaluate';
import { manifestText } from '../report';
import { BASELINE_LABELS } from '../templates';
import { openDatasetInStatistics } from '../handoff';
import type { SplitReport } from '../types';
import { ActionButton, LabeledInput, Notice, formatNum, formatPct } from './controls';
import { createHypothesisStyles } from './theme';

function splitSummary(split: SplitReport): string {
  if (split.regression) {
    const r = split.regression;
    return `${split.name}: RMSE ${formatNum(r.rmse)} | MAE ${formatNum(r.mae)} | ${r.mape === undefined ? 'MAPE n/a' : `MAPE ${formatPct(r.mape, 2)}`} | direction ${formatPct(r.directionalAccuracy)} | 80% coverage ${formatPct(r.intervalCoverage)}`;
  }
  if (split.classification) {
    const c = split.classification;
    return `${split.name}: accuracy ${formatPct(c.accuracy)} | Brier ${formatNum(c.brierScore)} | calibration error ${formatNum(c.calibrationError)}`;
  }
  return `${split.name}: no metrics`;
}

/** Each split's main score side by side, so a result that only holds in training is visible. */
function splitChart(splits: SplitReport[]): ChartSpec | null {
  const scored = splits.map((s) => ({ name: s.name, value: s.regression?.rmse ?? (s.classification ? s.classification.accuracy * 100 : undefined) }))
    .filter((s): s is { name: SplitReport['name']; value: number } => Number.isFinite(s.value));
  if (scored.length < 2) return null;
  const title = splits.some((s) => s.regression) ? 'Typical miss (RMSE) by split, lower is better' : 'Accuracy by split (%), higher is better';
  return { type: 'bar', title, labels: scored.map((s) => s.name), values: scored.map((s) => s.value), source: 'this saved run' };
}

const RunChip: React.FC<{ run: SavedRun; active: boolean; onPick: () => void }> = ({ run, active, onPick }) => {
  const { colors } = useTheme();
  const styles = createHypothesisStyles(colors);
  return (
    <TouchableOpacity
      style={[styles.chip, active && styles.chipActive]}
      onPress={onPick}
      accessibilityRole="button"
      accessibilityLabel={`Open saved run ${run.name}`}
      accessibilityState={{ selected: active }}
      testID={`hypothesis-run-chip-${run.id}`}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{`${run.name} (v${run.protocolVersion})`}</Text>
    </TouchableOpacity>
  );
};

export const ResultsTab: React.FC<{ onPaperStarted: () => void; onNeedData?: () => void; onOpenRegression?: () => void }> = ({ onPaperStarted, onNeedData, onOpenRegression }) => {
  const { colors } = useTheme();
  const styles = createHypothesisStyles(colors);
  const navigation = useNavigation<any>();
  const runs = useHypothesisStore((s) => s.runs);
  const dataset = useHypothesisStore((s) => s.dataset);
  const activeRunId = useHypothesisStore((s) => s.activeRunId);
  const setActiveRun = useHypothesisStore((s) => s.setActiveRun);
  const updateReport = useHypothesisStore((s) => s.updateReport);
  const renameRun = useHypothesisStore((s) => s.renameRun);
  const deleteRun = useHypothesisStore((s) => s.deleteRun);
  const runExploratory = useHypothesisStore((s) => s.runExploratory);
  const reproduceRun = useHypothesisStore((s) => s.reproduceRun);
  const startPaperExperiment = useHypothesisStore((s) => s.startPaperExperiment);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [nameDraft, setNameDraft] = useState<{ id: string; text: string } | null>(null);
  const run = runs.find((item) => item.id === activeRunId) ?? runs[0];

  if (!run) {
    return (
      <ScrollView contentContainerStyle={styles.content} testID="hypothesis-report-tab">
        <Text style={styles.pageTitle}>Saved reports</Text>
        <Text style={styles.small}>No saved runs yet. {dataset ? 'Run one now, or set your own protocol first.' : 'Get data first, then run a test.'}</Text>
        <View style={styles.row}>
          {dataset
            ? <ActionButton label="Run the test now" primary onPress={() => { const r = runExploratory(); if (!r.ok) setError(r.error ?? 'The test could not run.'); }} testID="hypothesis-report-run" />
            : <ActionButton label="Get data" primary onPress={() => onNeedData?.()} testID="hypothesis-report-get-data" />}
        </View>
        <Notice text={error} tone="error" testID="hypothesis-report-error" />
      </ScrollView>
    );
  }
  const result = run.result;
  const holdout = result.splits.find((s) => s.name === 'holdout');
  const validation = result.splits.find((s) => s.name === 'validation');
  const training = result.splits.find((s) => s.name === 'train');
  const chart = splitChart(result.splits);

  const onReproduce = (): void => {
    setError(''); setNotice('');
    const check = reproduceRun(run.id);
    if (check.reproducible) setNotice('Reproduced: the same data and settings gave the same results.');
    else setError(`Not reproduced. ${check.differences.join(' ') || 'The saved run could not be reproduced.'}`);
  };
  const onCopy = (): void => {
    try {
      Clipboard.setString(evaluationToJson(result));
      setNotice('Copied the full run as JSON to the clipboard.');
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    }
  };
  const onPaper = (): void => {
    setError(''); setNotice('');
    const started = startPaperExperiment(run.id);
    if (!started.ok) { setError(started.error ?? 'Could not start a paper test.'); return; }
    setNotice('Frozen model saved. The paper test is off until you opt in on the Paper test tab.');
    onPaperStarted();
  };
  const confirmDelete = (): void => {
    Alert.alert('Delete this saved run?', 'The saved report and results are removed from this device. Paper-test ledger entries are not changed.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { deleteRun(run.id); setNotice('Run deleted. The paper-test ledger is not changed.'); } },
    ]);
  };

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" testID="hypothesis-report-tab">
      <Text style={styles.pageTitle}>Saved report</Text>
      <View style={styles.row}>
        {runs.map((item) => <RunChip key={item.id} run={item} active={item.id === run.id} onPick={() => { setActiveRun(item.id); setNotice(''); setError(''); }} />)}
      </View>
      <View style={styles.banner} testID="hypothesis-verdict">
        <Text style={styles.body}>{result.failedHypothesis ? 'Failed hypothesis: the holdout result did not beat the baseline. This is a valid result.' : 'The holdout result beat the baseline on this test. One test is a clue, not proof.'}</Text>
        <Text style={styles.small}>{`Protocol version ${run.protocolVersion} | baseline ${BASELINE_LABELS[run.config.baseline]} | data ${run.datasetHash.slice(0, 12)}...`}</Text>
      </View>
      <View style={styles.metricGrid}>
        {[training, validation, holdout].filter((s): s is SplitReport => !!s).map((split) => (
          <View key={split.name} style={styles.metricCard} testID={`hypothesis-split-${split.name}`}>
            <Text style={styles.label}>{split.name}</Text>
            {split.regression && (
              <>
                <Text style={styles.metricValue}>{formatNum(split.regression.rmse)}</Text>
                <Text style={styles.small}>{`RMSE | MAE ${formatNum(split.regression.mae)} | direction ${formatPct(split.regression.directionalAccuracy)}`}</Text>
                <Text style={styles.small}>{`80% coverage ${formatPct(split.regression.intervalCoverage)}`}</Text>
              </>
            )}
            {split.classification && (
              <>
                <Text style={styles.metricValue}>{formatPct(split.classification.accuracy)}</Text>
                <Text style={styles.small}>{`accuracy | Brier ${formatNum(split.classification.brierScore)}`}</Text>
                <Text style={styles.small}>{`calibration error ${formatNum(split.classification.calibrationError)}`}</Text>
              </>
            )}
          </View>
        ))}
      </View>
      {!!chart && <ChartCard spec={chart} />}
      {!!result.trading && (
        <View style={styles.card} testID="hypothesis-trading">
          <Text style={styles.sectionTitle}>Paper backtest only</Text>
          <Text style={styles.small}>No order was sent, no broker is connected, and no real money is involved.</Text>
          <Text style={styles.body}>{`Net return ${formatPct(result.trading.netReturn, 2)} vs buy-and-hold ${formatPct(result.trading.benchmarkReturn, 2)}`}</Text>
          <Text style={styles.small}>{`Max drawdown ${formatPct(result.trading.maxDrawdown, 2)} | Sharpe ${formatNum(result.trading.sharpe, 2)} (noisy on short samples)`}</Text>
          <Text style={styles.small}>{`Turnover ${formatNum(result.trading.turnover, 3)} | trades ${result.trading.trades} | costs ${result.trading.costBps} bps + slippage ${result.trading.slippageBps} bps`}</Text>
        </View>
      )}
      {!!result.sensitivity.length && (
        <View style={styles.card} testID="hypothesis-sensitivity">
          <Text style={styles.sectionTitle}>Sensitivity checks</Text>
          {result.sensitivity.map((row) => (
            <Text key={row.label} style={styles.small}>{row.netReturn !== undefined ? `${row.label}: ${formatPct(row.netReturn, 2)}` : row.rmse !== undefined ? `${row.label}: ${formatNum(row.rmse)}` : `${row.label}: ${formatNum(row.value)}`}</Text>
          ))}
        </View>
      )}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Split summary</Text>
        {result.splits.map((split) => <Text key={split.name} style={styles.small}>{splitSummary(split)}</Text>)}
      </View>
      {!!result.warnings.length && (
        <View style={styles.card} testID="hypothesis-warnings">
          <Text style={styles.sectionTitle}>Warnings and cautions</Text>
          {result.warnings.map((warning) => <Text key={warning} style={styles.small}>{`- ${warning}`}</Text>)}
        </View>
      )}
      {!!result.manifest && (
        <View style={styles.card} testID="hypothesis-manifest">
          <Text style={styles.sectionTitle}>Reproducibility manifest</Text>
          <Text style={styles.muted}>{manifestText(result.manifest)}</Text>
        </View>
      )}
      <ExplainResults key={run.id} title={run.name} results={() => [run.reportDraft, ...result.splits.map(splitSummary), ...result.warnings].join('\n')} />
      <LabeledInput
        label="Editable report"
        hint="Your edits stay with this saved run. The manifest and results do not change."
        value={run.reportDraft}
        onChangeText={(text) => { updateReport(run.id, text); setNotice('Report saved on this device.'); }}
        multiline
        testID="hypothesis-report-text"
      />
      <LabeledInput
        label="Run name"
        value={nameDraft?.id === run.id ? nameDraft.text : run.name}
        onChangeText={(name) => { setNameDraft({ id: run.id, text: name }); renameRun(run.id, name); }}
        onBlur={() => setNameDraft(null)}
        testID="hypothesis-run-name"
      />
      <View style={styles.row}>
        <ActionButton label="Check reproducibility" onPress={onReproduce} testID="hypothesis-reproduce" />
        <ActionButton label="Copy JSON export" onPress={onCopy} testID="hypothesis-export" />
        <ActionButton label="Use for paper test" onPress={onPaper} primary testID="hypothesis-start-paper" />
        <ActionButton label="Fit a regression" onPress={() => { if (onOpenRegression) onOpenRegression(); else openDatasetInStatistics(navigation, dataset); }} disabled={!dataset} testID="hypothesis-open-statistics" />
        <ActionButton label="Delete run" onPress={confirmDelete} testID="hypothesis-delete-run" />
      </View>
      <Notice text={error} tone="error" testID="hypothesis-report-error" />
      <Notice text={notice} tone="success" testID="hypothesis-report-notice" />
    </ScrollView>
  );
};

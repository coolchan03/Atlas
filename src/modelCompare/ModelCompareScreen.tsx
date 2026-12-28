/**
 * Manual model comparison screen (S3-03). Pick two installed local models and run the same fixed test
 * prompts on each, one after the other. The report shows both answers, measured or estimated speed,
 * memory estimate, typed errors and an honest compatibility verdict. Nothing here routes chat or changes
 * the selected model. Reports stay on this device and can be copied as plain text.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Clipboard, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { useAppStore } from '../stores';
import { CompareEmpty } from './CompareEmpty';
import { CompareResults } from './CompareResults';
import { CompareSetup } from './CompareSetup';
import { compareModels, type CompareProgress } from './engine';
import { BUILTIN_FIXTURES, canAddCustomFixture, makeCustomFixture } from './fixtures';
import { canCompare, chooseModel, toCompareModel, type ModelPair } from './models';
import { formatComparisonReport } from './report';
import { createRealCompareRunner } from './runner';
import { loadComparisonReports, saveComparisonReport } from './store';
import { canStartBenchmark, stopComparison } from './stopControl';
import type { CompareFixture, CompareModel, CompareRunner, ComparisonReport } from './types';

interface Props {
  embedded?: boolean;
  /** Tests inject a runner; the screen builds the real local-engine runner when this is left out. */
  runner?: CompareRunner;
  onOpenModels?: () => void;
}

const BUILTIN_IDS = BUILTIN_FIXTURES.map((fixture) => fixture.id);
const STAGE_TEXT: Record<CompareProgress['stage'], string> = {
  checking: 'Checking memory fit',
  loading: 'Loading model',
  running: 'Running a test prompt',
  unloading: 'Freeing memory',
  done: 'Finishing the report',
  cancelled: 'Stopping',
};

function newCustomId(): string {
  return `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function progressLine(progress: CompareProgress | null, models: [CompareModel, CompareModel] | null): string | null {
  if (!progress || !models) return null;
  return `${STAGE_TEXT[progress.stage]}: ${models[progress.modelIndex]?.name ?? 'model'}`;
}

export const ModelCompareScreen: React.FC<Props> = ({ embedded = false, runner: givenRunner, onOpenModels }) => {
  const { colors } = useTheme();
  const installed = useAppStore((state) => state.downloadedModels);
  const models = useMemo(() => installed.map(toCompareModel), [installed]);
  const runner = useMemo(() => givenRunner ?? createRealCompareRunner(), [givenRunner]);
  const [pair, setPair] = useState<ModelPair>({ a: null, b: null });
  const [fixtures, setFixtures] = useState<CompareFixture[]>(BUILTIN_FIXTURES);
  const [selectedIds, setSelectedIds] = useState<string[]>(BUILTIN_IDS);
  const [customTitle, setCustomTitle] = useState('');
  const [customPrompt, setCustomPrompt] = useState('');
  const [customExpected, setCustomExpected] = useState('');
  const [report, setReport] = useState<ComparisonReport | null>(null);
  const [saved, setSaved] = useState<ComparisonReport[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<CompareProgress | null>(null);
  const [status, setStatus] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const [stopPending, setStopPending] = useState(false);
  const [stopUnverified, setStopUnverified] = useState(false);
  const [stopError, setStopError] = useState('');
  const stoppingRef = useRef(false);
  const cancelRef = useRef(false);
  const runningRef = useRef(false);
  const ranRef = useRef(false);
  const runningModels = useRef<[CompareModel, CompareModel] | null>(null);
  const currentModel = useRef<CompareModel | null>(null);

  useEffect(() => {
    let live = true;
    loadComparisonReports().then((list) => {
      if (!live) return;
      setSaved(list);
      if (list[0] && !ranRef.current) setReport(list[0]);
    }).catch(() => undefined);
    return () => { live = false; };
  }, []);

  useEffect(() => () => {
    if (!runningRef.current) return;
    cancelRef.current = true;
    void stopComparison(runner, currentModel.current);
  }, [runner]);

  const selectedFixtures = useMemo(() => fixtures.filter((fixture) => selectedIds.includes(fixture.id)), [fixtures, selectedIds]);
  const modelA = models.find((model) => model.id === pair.a);
  const modelB = models.find((model) => model.id === pair.b);
  const hasSelectedFixtures = selectedFixtures.length > 0;
  const readyToRun = canCompare(pair) && hasSelectedFixtures && canStartBenchmark({ busy, stopPending, stopUnverified });

  const toggleFixture = (id: string): void => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const addCustom = (): void => {
    if (!canAddCustomFixture(fixtures, customPrompt)) return;
    const fixture = makeCustomFixture({ id: newCustomId(), title: customTitle, prompt: customPrompt, expected: customExpected });
    setFixtures((prev) => [...prev, fixture]);
    setSelectedIds((prev) => [...prev, fixture.id]);
    setCustomTitle('');
    setCustomPrompt('');
    setCustomExpected('');
    setStatus(`Added "${fixture.title}" to this comparison.`);
  };

  const removeCustom = (id: string): void => {
    setFixtures((prev) => prev.filter((fixture) => fixture.id !== id));
    setSelectedIds((prev) => prev.filter((item) => item !== id));
  };

  const stopNow = async (): Promise<boolean> => {
    if (stoppingRef.current) return false;
    stoppingRef.current = true;
    setStopPending(true);
    const target = currentModel.current ?? runningModels.current?.[0] ?? null;
    const result = await stopComparison(runner, target);
    stoppingRef.current = false;
    setStopPending(false);
    if (result.ok) {
      setStopError('');
      setStopUnverified(false);
      setStatus((previous) => (previous.startsWith('Could not stop') ? 'The model stopped.' : previous));
      return true;
    }
    const message = result.error ?? 'The model did not confirm that it stopped.';
    setStopError(message);
    setStopUnverified(true);
    setStatus(`Could not stop the model: ${message} Press Try stop again before starting another benchmark.`);
    return false;
  };
  const cancelRun = (): void => {
    cancelRef.current = true;
    setStopError('');
    setStatus('Stopping after the current answer...');
    void stopNow();
  };

  const run = async (): Promise<void> => {
    if (!readyToRun || !modelA || !modelB) return;
    const chosen: [CompareModel, CompareModel] = [modelA, modelB];
    cancelRef.current = false;
    runningRef.current = true;
    ranRef.current = true;
    runningModels.current = chosen;
    setBusy(true);
    setReport(null);
    setCopyStatus('');
    setProgress(null);
    setStatus('Checking both models on this device...');
    try {
      const result = await compareModels({
        models: chosen,
        fixtures: selectedFixtures,
        runner,
        isCancelled: () => cancelRef.current,
        onProgress: (next) => {
          setProgress(next);
          currentModel.current = chosen[next.modelIndex];
        },
      });
      setReport(result);
      try {
        setSaved(await saveComparisonReport(result));
        setStatus(result.cancelled ? 'Stopped. Partial report saved on this device.' : 'Comparison saved on this device.');
      } catch {
        setStatus('The report is ready, but it could not be saved on this device.');
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setStatus(`The comparison could not finish: ${message.slice(0, 200)}`);
    } finally {
      runningRef.current = false;
      setBusy(false);
      setProgress(null);
      runningModels.current = null;
      currentModel.current = null;
    }
  };

  const copyReport = (): void => {
    if (!report) return;
    try {
      Clipboard.setString(formatComparisonReport(report));
      setCopyStatus('Report copied as plain text.');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setCopyStatus(`Could not copy the report: ${message.slice(0, 120)}`);
    }
  };

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={embedded ? [] : ['top']} testID="model-compare-screen">
      {!embedded && <ScreenHeader title="Compare models" />}
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {embedded && <Text style={[styles.pageTitle, { color: colors.text }]}>Compare models</Text>}
        <Text style={[styles.intro, { color: colors.textSecondary }]}>
          Run the same fixed prompts on two installed local models, one after the other. You see both answers, speed,
          memory use and errors side by side. This is a manual check only. It does not pick a model, route requests or
          change your selected chat model. Each model is loaded in turn and freed after the check.
        </Text>

        {models.length < 2 ? (
          <CompareEmpty modelCount={models.length} onOpenModels={onOpenModels} />
        ) : (
          <CompareSetup
            models={models} pair={pair} busy={busy} fixtures={fixtures} selectedIds={selectedIds}
            customTitle={customTitle} customPrompt={customPrompt} customExpected={customExpected}
            readyToRun={readyToRun} hasSelectedFixtures={hasSelectedFixtures}
            showPickHint={!canCompare(pair)} progressText={progressLine(progress, runningModels.current)}
            onPick={(side, id) => setPair((prev) => chooseModel(prev, side, id))}
            onToggleFixture={toggleFixture} onAddCustom={addCustom} onRemoveCustom={removeCustom}
            onCustomTitle={setCustomTitle} onCustomPrompt={setCustomPrompt} onCustomExpected={setCustomExpected}
            onRun={() => { void run(); }} onCancel={cancelRun}
          />
        )}

        {!!status && <Text style={[styles.status, { color: colors.textSecondary }]} testID="compare-status">{status}</Text>}
        {stopUnverified && (
          <View style={[styles.card, { borderColor: colors.error, backgroundColor: colors.surface }]} testID="compare-stop-block">
            <Text style={[styles.status, { color: colors.error }]} testID="compare-stop-error">{stopError || 'The model did not confirm that it stopped.'}</Text>
            <TouchableOpacity style={[styles.secondaryBtn, styles.selfStart, { borderColor: colors.primary }]} onPress={() => { void stopNow(); }} accessibilityRole="button" accessibilityLabel="Try to stop the model again" testID="compare-stop-retry">
              <Text style={[styles.secondaryText, { color: colors.primary }]}>{stopPending ? 'Stopping...' : 'Try stop again'}</Text>
            </TouchableOpacity>
          </View>
        )}
        {!!report && (
          <View style={styles.resultsWrap}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Result</Text>
            <Text style={[styles.hint, { color: colors.textMuted }]}>{`Saved report from ${report.createdAt.replace('T', ' ').slice(0, 19)} UTC`}</Text>
            <CompareResults report={report} />
            <TouchableOpacity style={[styles.secondaryBtn, styles.selfStart, { borderColor: colors.primary }]} onPress={copyReport} accessibilityRole="button" accessibilityLabel="Copy report as text" testID="compare-copy">
              <Text style={[styles.secondaryText, { color: colors.primary }]}>Copy report as text</Text>
            </TouchableOpacity>
            {!!copyStatus && <Text style={[styles.status, { color: colors.textSecondary }]} testID="compare-copy-status">{copyStatus}</Text>}
          </View>
        )}
        {saved.length > 0 && (
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="compare-saved-list">
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Saved reports on this device</Text>
            {saved.map((item) => (
              <TouchableOpacity key={item.id} style={[styles.savedRow, { borderColor: colors.border }]} onPress={() => { setReport(item); setCopyStatus(''); }} accessibilityRole="button" accessibilityLabel={`Open saved report for ${item.models[0].model.name} and ${item.models[1].model.name}`} testID={`compare-report-${item.id}`}>
                <Icon name="file-text" size={18} color={colors.textSecondary} />
                <View style={styles.savedBody}>
                  <Text style={[styles.fixtureTitle, { color: colors.text }]} numberOfLines={1}>{`${item.models[0].model.name} and ${item.models[1].model.name}`}</Text>
                  <Text style={[styles.hint, { color: colors.textMuted }]}>{`${item.createdAt.replace('T', ' ').slice(0, 16)} UTC${item.cancelled ? ' · stopped early' : ''}`}</Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: SPACING.md, paddingBottom: SPACING.xxl, gap: SPACING.md, width: '100%', maxWidth: 960, alignSelf: 'center' },
  pageTitle: { ...TYPOGRAPHY.h2, fontWeight: '400' },
  intro: { ...TYPOGRAPHY.bodySmall },
  card: { borderWidth: 1, borderRadius: 12, padding: SPACING.md, gap: SPACING.sm },
  sectionTitle: { ...TYPOGRAPHY.h3, fontWeight: '400' },
  hint: { ...TYPOGRAPHY.bodySmall },
  secondaryBtn: { minHeight: 48, borderWidth: 1, borderRadius: 10, paddingHorizontal: SPACING.md, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { ...TYPOGRAPHY.body, fontWeight: '400' },
  selfStart: { alignSelf: 'flex-start' },
  status: { ...TYPOGRAPHY.bodySmall },
  resultsWrap: { gap: SPACING.sm },
  savedRow: { minHeight: 48, borderWidth: 1, borderRadius: 10, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  savedBody: { flex: 1, minWidth: 0 },
  fixtureTitle: { ...TYPOGRAPHY.body, fontWeight: '400' },
});

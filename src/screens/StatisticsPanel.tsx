/**
 * Statistics mini app: paste a table, choose a target and predictors, fit an OLS regression, and run shared group tests.
 * The numerical work runs locally through src/statistics; an AI can explain the output but cannot invent it.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View, type StyleProp, type TextStyle } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { useWideLayout } from '../hooks/useWideLayout';
import { Button } from '../components/Button';
import { numericColumns, parseDataText, suggestColumns } from '../statistics/parse';
import { runRegression } from '../statistics/fit';
import type { HoldoutMode, MissingPolicy, RegressionResult } from '../statistics/types';
import { statisticsInputSignature } from '../statistics/inputSignature';
import { saveStatisticsCsv, saveStatisticsXlsx } from '../statistics/exportFiles';
import { StatisticsAnalysisPanel } from '../components/StatisticsAnalysisPanel';
import { StatisticsResults } from './StatisticsResults';

const SAMPLE = [
  'size,rooms,age,price',
  '1200,2,18,240000', '1500,3,12,310000', '1800,3,8,355000', '2100,4,5,410000',
  '2400,4,3,465000', '1700,3,15,330000', '2000,3,10,390000', '2600,4,2,520000',
  '1400,2,20,275000', '1900,3,9,372000', '2300,4,6,448000', '1600,3,14,318000',
].join('\n');

const CONFIDENCE_LEVELS = [90, 95, 99] as const;

const ChoiceChip: React.FC<{ label: string; selected: boolean; onPress: () => void; testID: string; role?: 'radio' | 'checkbox' }> = ({
  label, selected, onPress, testID, role = 'radio',
}) => {
  const { colors } = useTheme();
  return (
    <TouchableOpacity onPress={onPress} accessibilityRole={role} accessibilityLabel={label} accessibilityState={{ selected, checked: selected }} testID={testID} style={[styles.chip, { borderColor: selected ? colors.primary : colors.border, backgroundColor: selected ? colors.surfaceHover : colors.surface }]}>
      <Text style={[styles.chipText, { color: selected ? colors.primary : colors.text }]}>{label}</Text>
    </TouchableOpacity>
  );
};

interface SetupProps {
  choices: string[];
  candidates: string[];
  target: string;
  predictors: string[];
  confidence: number;
  missingPolicy: MissingPolicy;
  includeIntercept: boolean;
  robust: boolean;
  foldsText: string;
  holdoutText: string;
  holdoutMode: HoldoutMode;
  error: string;
  inputStyle: StyleProp<TextStyle>;
  onTarget: (name: string) => void;
  onTogglePredictor: (name: string) => void;
  onConfidence: (level: number) => void;
  onMissing: (policy: MissingPolicy) => void;
  onIntercept: (value: boolean) => void;
  onRobust: (value: boolean) => void;
  onFolds: (value: string) => void;
  onHoldout: (value: string) => void;
  onHoldoutMode: (mode: HoldoutMode) => void;
  onRun: () => void;
}

/** Target, predictor and option cards, split out so the screen stays within the complexity limit. */
const StatisticsSetup: React.FC<SetupProps> = (props) => {
  const { colors } = useTheme();
  const { choices, candidates, target, predictors, confidence, missingPolicy, includeIntercept, robust, foldsText, holdoutText, holdoutMode, error, inputStyle, onTarget, onTogglePredictor, onConfidence, onMissing, onIntercept, onRobust, onFolds, onHoldout, onHoldoutMode, onRun } = props;
  return (
    <>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text accessibilityRole="header" style={[styles.label, { color: colors.text }]}>TARGET (WHAT TO EXPLAIN)</Text>
        <View style={styles.chips} testID="stats-targets">
          {choices.map((name) => (
            <ChoiceChip key={name} label={name} selected={target === name} onPress={() => onTarget(name)} testID={`stats-target-${name}`} />
          ))}
        </View>
        <Text accessibilityRole="header" style={[styles.label, { color: colors.text }]}>PREDICTORS</Text>
        <View style={styles.chips} testID="stats-predictors">
          {candidates.map((name) => (
            <ChoiceChip key={name} label={name} selected={predictors.includes(name)} onPress={() => onTogglePredictor(name)}
              testID={`stats-predictor-${name}`} role="checkbox" />
          ))}
        </View>
        {!candidates.length && <Text style={[styles.error, { color: colors.error }]}>This table needs at least two numeric columns: one target and one predictor.</Text>}
        {!predictors.length && !!candidates.length && <Text style={[styles.error, { color: colors.error }]}>Choose at least one predictor.</Text>}
      </View>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text accessibilityRole="header" style={[styles.label, { color: colors.text }]}>OPTIONS</Text>
        <Text style={[styles.hint, { color: colors.textSecondary }]}>Confidence level</Text>
        <View style={styles.chips}>
          {CONFIDENCE_LEVELS.map((level) => (
            <ChoiceChip key={level} label={`${level}%`} selected={confidence === level} onPress={() => onConfidence(level)} testID={`stats-confidence-${level}`} />
          ))}
        </View>
        <Text style={[styles.hint, { color: colors.textSecondary }]}>Missing data</Text>
        <View style={styles.chips}>
          <ChoiceChip label="Use complete rows only" selected={missingPolicy === 'complete'} onPress={() => onMissing('complete')} testID="stats-missing-complete" />
          <ChoiceChip label="Fill predictors with mean" selected={missingPolicy === 'mean'} onPress={() => onMissing('mean')} testID="stats-missing-mean" />
        </View>
        <View style={styles.switchRow}>
          <Text style={[styles.switchLabel, { color: colors.text }]}>Include an intercept</Text>
          <Switch value={includeIntercept} onValueChange={onIntercept} accessibilityLabel="Include an intercept" testID="stats-intercept" />
        </View>
        <View style={styles.switchRow}>
          <Text style={[styles.switchLabel, { color: colors.text }]}>Robust errors (HC3)</Text>
          <Switch value={robust} onValueChange={onRobust} accessibilityLabel="Use robust errors" testID="stats-robust" />
        </View>
        <View style={styles.numbers}>
          <View style={styles.numberField}>
            <Text style={[styles.hint, { color: colors.textSecondary }]}>Cross-validation folds (0 off)</Text>
            <TextInput value={foldsText} onChangeText={onFolds} keyboardType="number-pad" testID="stats-folds"
              accessibilityLabel="Cross-validation folds" style={[inputStyle, styles.smallInput]} />
          </View>
          <View style={styles.numberField}>
            <Text style={[styles.hint, { color: colors.textSecondary }]}>Test rows held out (%)</Text>
            <TextInput value={holdoutText} onChangeText={onHoldout} keyboardType="number-pad" testID="stats-holdout-input"
              accessibilityLabel="Holdout share percent" style={[inputStyle, styles.smallInput]} />
          </View>
        </View>
        <Text style={[styles.hint, { color: colors.textSecondary }]}>Rows used for holdout and cross-validation</Text>
        <View style={styles.chips}>
          <ChoiceChip label="Last rows" selected={holdoutMode === 'tail'} onPress={() => onHoldoutMode('tail')} testID="stats-holdout-tail" />
          <ChoiceChip label="Random rows (fixed seed)" selected={holdoutMode === 'random'} onPress={() => onHoldoutMode('random')} testID="stats-holdout-random" />
        </View>
        <Text style={[styles.hint, { color: colors.textSecondary }]}>Missing predictor cells are filled from the training rows only in checks, so test rows cannot change the model.</Text>
      </View>

      <Button title="Run regression" onPress={onRun} disabled={!target || !predictors.length}
        icon={<Icon name="play" size={16} color={colors.text} />} testID="stats-run" />
      {!!error && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.error, { color: colors.error }]} testID="stats-error">{error}</Text>}
    </>
  );
};

/** Screen state and handlers, split out so the screen component stays within the complexity limit. */
function useStatisticsState(labData: string) {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const handoffData = typeof route?.params?.dataText === 'string' ? route.params.dataText : labData;
  const [dataText, setDataText] = useState(handoffData);
  const [mode, setMode] = useState<'regression' | 'analysis'>('regression');
  const [targetChoice, setTargetChoice] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[] | null>(null);
  const [includeIntercept, setIncludeIntercept] = useState(true);
  const [missingPolicy, setMissingPolicy] = useState<MissingPolicy>('complete');
  const [robust, setRobust] = useState(false);
  const [confidence, setConfidence] = useState<number>(95);
  const [foldsText, setFoldsText] = useState('5');
  const [holdoutText, setHoldoutText] = useState('20');
  const [holdoutMode, setHoldoutMode] = useState<HoldoutMode>('tail');
  const [result, setResult] = useState<RegressionResult | null>(null);
  const [resultSignature, setResultSignature] = useState('');
  const [error, setError] = useState('');
  const [exportNote, setExportNote] = useState('');
  const [exporting, setExporting] = useState<'csv' | 'xlsx' | null>(null);

  useEffect(() => {
    if (!handoffData) return;
    setDataText(handoffData); setTargetChoice(null); setPicked(null);
    setResult(null); setResultSignature(''); setError(''); setExportNote('');
  }, [handoffData]);

  const parsed = useMemo(() => parseDataText(dataText), [dataText]);
  const table = parsed.table;
  const numeric = useMemo(() => numericColumns(table), [table]);
  const suggested = useMemo(() => suggestColumns(table), [table]);
  const choices = table ? [...numeric, ...table.columns.filter((name) => !numeric.includes(name))] : [];
  const target = targetChoice && table?.columns.includes(targetChoice) ? targetChoice : suggested.target;
  const candidates = choices.filter((name) => name !== target);
  const numericChoices = numeric.filter((name) => name !== target);
  const defaultPredictors = numericChoices.length ? numericChoices : candidates;
  const predictors = (picked ?? defaultPredictors).filter((name) => name !== target && !!table?.columns.includes(name));

  const inputState = { dataText, target: target ?? null, predictors, includeIntercept, missingPolicy, robust, confidence, foldsText, holdoutText, holdoutMode };
  const currentSignature = statisticsInputSignature(inputState);
  const stale = !!result && resultSignature !== currentSignature;
  const reset = (text: string) => {
    setDataText(text); setTargetChoice(null); setPicked(null);
    setResult(null); setResultSignature(''); setError(''); setExportNote('');
  };
  const togglePredictor = (name: string) => {
    setPicked(predictors.includes(name) ? predictors.filter((item) => item !== name) : [...predictors, name]);
  };
  const run = () => {
    if (!table) return;
    const signature = statisticsInputSignature(inputState);
    const outcome = runRegression(table, {
      target, predictors, includeIntercept, missingPolicy,
      confidence: confidence / 100, robust,
      folds: Number(foldsText), holdoutPercent: Number(holdoutText),
      holdoutMode, seed: 42,
    });
    if (!outcome.ok) { setResult(null); setResultSignature(''); setError(outcome.error); setExportNote(''); return; }
    setError(''); setExportNote(''); setResult(outcome.result); setResultSignature(signature);
  };
  const exportResult = async (kind: 'csv' | 'xlsx') => {
    if (!result || stale) return;
    setExporting(kind); setExportNote('');
    try {
      const saved = kind === 'csv' ? await saveStatisticsCsv(result) : await saveStatisticsXlsx(result);
      setExportNote(saved ? `Saved ${saved}.` : 'Nothing was saved.');
    } catch (saveError) {
      setExportNote(saveError instanceof Error ? saveError.message : 'Could not save the file.');
    } finally {
      setExporting(null);
    }
  };
  return {
    navigation, dataText, reset, parsed, table, numeric, mode, setMode, choices, candidates, target, setTargetChoice, predictors,
    confidence, setConfidence, missingPolicy, setMissingPolicy, includeIntercept, setIncludeIntercept, robust, setRobust,
    foldsText, setFoldsText, holdoutText, setHoldoutText, holdoutMode, setHoldoutMode, togglePredictor, run,
    stale, result, exportNote, exporting, exportResult, error,
  };
}

/** Regression and group tests on a table: the lab's data when it has some, or one typed here. */
export const StatisticsPanel: React.FC<{ labData: string; onUseInLab: (text: string) => void }> = ({ labData, onUseInLab }) => {
  const { colors } = useTheme();
  const wide = useWideLayout(860);
  const {
    navigation, dataText, reset, parsed, table, numeric, mode, setMode, choices, candidates, target, setTargetChoice, predictors,
    confidence, setConfidence, missingPolicy, setMissingPolicy, includeIntercept, setIncludeIntercept, robust, setRobust,
    foldsText, setFoldsText, holdoutText, setHoldoutText, holdoutMode, setHoldoutMode, togglePredictor, run,
    stale, result, exportNote, exporting, exportResult, error,
  } = useStatisticsState(labData);
  const inputStyle = [styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }];

  return (
    <ScrollView contentContainerStyle={[styles.body, wide.column]} keyboardShouldPersistTaps="handled" testID="statistics-screen">
        <Button title="More analysis tools: forecasting, A/B tests, clustering, econometrics" variant="outline" onPress={() => navigation.navigate('AnalysisTools')} testID="statistics-analysis-tools" />
        <Text style={[styles.intro, { color: colors.textSecondary }]}>
          Fit a regression or run group tests, paired tests, correlation and ANOVA on your own data. Calculations, charts and intervals run on this device. An AI may explain the result, but it cannot change or invent these numbers.
        </Text>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text accessibilityRole="header" style={[styles.label, { color: colors.text }]}>DATA</Text>
          <Text style={[styles.hint, { color: colors.textSecondary }]}>
            Paste CSV or tab-separated rows. The first row holds column names. Empty cells, NA and null are treated as missing.
          </Text>
          <TextInput value={dataText} onChangeText={reset} multiline autoCapitalize="none" autoCorrect={false}
            placeholder={'size,rooms,age,price\n1200,2,18,240000\n1500,3,12,310000'} placeholderTextColor={colors.textMuted}
            style={[inputStyle, styles.dataInput]} testID="stats-data" accessibilityLabel="Data table" />
          <Button title="Use example data" variant="outline" size="small" onPress={() => reset(SAMPLE)} testID="stats-example"
            icon={<Icon name="file-text" size={16} color={colors.textSecondary} />} />
          <Button title="Open Formula helper with this table" variant="outline" size="small" onPress={() => navigation.navigate('Formula', { sample: dataText })} disabled={!dataText.trim()} testID="stats-open-formula-button" />
          <Button title="Use this table in the lab" variant="outline" size="small" onPress={() => onUseInLab(dataText)} disabled={!dataText.trim()} testID="stats-open-hypothesis-button" />
          {!table && !!dataText.trim() && !!parsed.error && (
            <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.error, { color: colors.error }]} testID="stats-parse-error">{parsed.error}</Text>
          )}
          {table && (
            <Text accessibilityLiveRegion="polite" style={[styles.hint, { color: colors.textSecondary }]} testID="stats-table-summary">
              {`${table.rows.length} data row${table.rows.length === 1 ? '' : 's'}, ${table.columns.length} column${table.columns.length === 1 ? '' : 's'}. Numeric columns: ${numeric.length ? numeric.join(', ') : 'none'}.`}
            </Text>
          )}
        </View>

        {table && (
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="stats-mode-card">
            <Text accessibilityRole="header" style={[styles.label, { color: colors.text }]}>WHAT TO DO</Text>
            <View style={styles.chips}>
              <ChoiceChip label="Regression" selected={mode === 'regression'} onPress={() => setMode('regression')} testID="stats-mode-regression" />
              <ChoiceChip label="Group tests and charts" selected={mode === 'analysis'} onPress={() => setMode('analysis')} testID="stats-mode-analysis" />
            </View>
          </View>
        )}

        {table && mode === 'regression' && (
          <StatisticsSetup choices={choices} candidates={candidates} target={target} predictors={predictors} confidence={confidence}
            missingPolicy={missingPolicy} includeIntercept={includeIntercept} robust={robust} foldsText={foldsText} holdoutText={holdoutText}
            holdoutMode={holdoutMode} error={error} inputStyle={inputStyle} onTarget={setTargetChoice} onTogglePredictor={togglePredictor}
            onConfidence={setConfidence} onMissing={setMissingPolicy} onIntercept={setIncludeIntercept} onRobust={setRobust}
            onFolds={setFoldsText} onHoldout={setHoldoutText} onHoldoutMode={setHoldoutMode} onRun={run} />
        )}
        {table && mode === 'analysis' && (
          <StatisticsAnalysisPanel table={table} testIDPrefix="stats" initialKind="two-sample" />
        )}

        {mode === 'regression' && stale && (
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="stats-stale">
            <Text style={[styles.label, { color: colors.text }]}>Settings changed — rerun</Text>
            <Text style={[styles.hint, { color: colors.textSecondary }]}>An input or option changed after the last run. The old result is hidden and exports are disabled until you run the regression again.</Text>
          </View>
        )}
        {mode === 'regression' && result && !stale && (
          <StatisticsResults result={result} exportNote={exportNote} exporting={exporting}
            onExportCsv={() => { void exportResult('csv'); }} onExportXlsx={() => { void exportResult('xlsx'); }} />
        )}
        <Text style={[styles.hint, { color: colors.textMuted }]}>
          This is a statistical model, not proof that one thing causes another. Check warnings, influential rows and out-of-sample results before making decisions.
        </Text>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  body: { padding: SPACING.lg, paddingBottom: SPACING.xxl * 2, gap: SPACING.md },
  intro: { ...TYPOGRAPHY.bodySmall },
  card: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, gap: SPACING.sm },
  label: { ...TYPOGRAPHY.h3 },
  hint: { ...TYPOGRAPHY.bodySmall },
  error: { ...TYPOGRAPHY.bodySmall },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: 8, padding: SPACING.md, minHeight: SIZES.touchTarget },
  dataInput: { minHeight: 150, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  chip: { minHeight: SIZES.touchTarget, justifyContent: 'center', paddingHorizontal: SPACING.md, borderWidth: 1, borderRadius: 18 },
  chipText: { ...TYPOGRAPHY.bodySmall },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm, minHeight: SIZES.touchTarget },
  switchLabel: { ...TYPOGRAPHY.body, flex: 1 },
  numbers: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.md },
  numberField: { flexGrow: 1, minWidth: 150, gap: SPACING.xs },
  smallInput: { minWidth: 80 },
});

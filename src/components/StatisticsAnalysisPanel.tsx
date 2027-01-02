/** Controls for the shared analysis workflow. Used inside Statistics and Hypothesis Lab. */
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { Button } from './Button';
import { AnalysisReport } from './AnalysisReport';
import { analyzeTable } from '../statistics/analysisTable';
import { numericColumns, parseNumberCell } from '../statistics/parse';
import { buildAnalysisPresentation } from '../statistics/presentation';
import type {
  AnalysisKind, AnalysisOutcome, AnalysisResult, CorrelationMethod, TableAnalysisConfig, VarianceChoice,
} from '../statistics/analysisTypes';
import type { DataTable } from '../statistics/types';

const KINDS: Array<{ id: AnalysisKind; label: string }> = [
  { id: 'descriptive', label: 'Describe' },
  { id: 'two-sample', label: 'Two groups' },
  { id: 'paired', label: 'Paired rows' },
  { id: 'correlation', label: 'Correlation' },
  { id: 'anova', label: 'ANOVA' },
];
const CONFIDENCES = [90, 95, 99] as const;
const VARIANCES: Array<{ id: VarianceChoice; label: string }> = [
  { id: 'auto', label: 'Choose automatically' },
  { id: 'classic', label: 'Pooled / classic' },
  { id: 'welch', label: 'Welch (unequal variances)' },
];
const METHODS: Array<{ id: CorrelationMethod; label: string }> = [
  { id: 'pearson', label: 'Pearson' },
  { id: 'spearman', label: 'Spearman ranks' },
];

const Chip: React.FC<{ label: string; selected: boolean; onPress: () => void; testID: string }> = ({ label, selected, onPress, testID }) => {
  const { colors } = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected, checked: selected }} testID={testID}
      style={[styles.chip, { borderColor: selected ? colors.primary : colors.border, backgroundColor: selected ? colors.surfaceHover : colors.surface }]} accessibilityLabel={label}>
      <Text style={[styles.chipText, { color: selected ? colors.primary : colors.text }]}>{label}</Text>
    </TouchableOpacity>
  );
};

const ChipRow: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.group}>
      <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
      <View style={styles.chips}>{children}</View>
    </View>
  );
};

function distinctLabels(table: DataTable, column: string): number {
  const index = table.columns.indexOf(column);
  if (index < 0) return 0;
  const labels = new Set<string>();
  for (const row of table.rows) {
    const value = String(row[index] ?? '').trim();
    if (value) labels.add(value);
  }
  return labels.size;
}

function suggestedGroupColumn(table: DataTable | null, numeric: string[]): string {
  if (!table) return '';
  const categorical = table.columns.find((column) => !numeric.includes(column) && distinctLabels(table, column) >= 2 && distinctLabels(table, column) <= 12);
  return categorical ?? table.columns.find((column) => distinctLabels(table, column) >= 2) ?? table.columns[0] ?? '';
}

function pickAllowed(pick: string | null, allowed: string[], fallback: string): string {
  return pick && allowed.includes(pick) ? pick : fallback;
}

function groupValues(table: DataTable | null, column: string, valueColumn: string): string[] {
  if (!table) return [];
  const index = table.columns.indexOf(column);
  const valueIndex = table.columns.indexOf(valueColumn);
  if (index < 0) return [];
  const values: string[] = [];
  for (const row of table.rows) {
    const value = String(row[index] ?? '').trim();
    if (!value || values.includes(value)) continue;
    if (valueIndex >= 0) {
      const parsed = parseNumberCell(row[valueIndex]);
      if (parsed === null || Number.isNaN(parsed)) continue;
    }
    values.push(value);
  }
  return values;
}

function resolveColumns(input: {
  table: DataTable | null; numeric: string[]; defaultGroup: string;
  picks: { group: string | null; value: string | null; x: string | null; y: string | null };
}) {
  const { table, numeric, defaultGroup, picks } = input;
  const columns = table?.columns ?? [];
  const groupColumn = pickAllowed(picks.group, columns, defaultGroup);
  const valueColumn = pickAllowed(picks.value, numeric, numeric[0] ?? '');
  const xColumn = pickAllowed(picks.x, numeric, numeric[0] ?? '');
  const fallbackY = numeric.find((name) => name !== xColumn) ?? '';
  const yColumn = picks.y && numeric.includes(picks.y) && picks.y !== xColumn ? picks.y : fallbackY;
  return { groupColumn, valueColumn, xColumn, yColumn };
}

function buildAnalysisConfig(input: {
  kind: AnalysisKind; confidence: number; variance: VarianceChoice; method: CorrelationMethod;
  groupColumn: string; valueColumn: string; xColumn: string; yColumn: string; firstGroup: string; secondGroup: string;
}): TableAnalysisConfig {
  const { kind, confidence, variance, method, groupColumn, valueColumn, xColumn, yColumn, firstGroup, secondGroup } = input;
  const config: TableAnalysisConfig = { kind, confidence: confidence / 100, variance, method };
  if (kind === 'two-sample' || kind === 'anova') {
    config.groupColumn = groupColumn; config.valueColumn = valueColumn;
  }
  if (kind === 'two-sample') {
    config.firstGroup = firstGroup; config.secondGroup = secondGroup;
  }
  if (kind === 'paired' || kind === 'correlation') {
    config.xColumn = xColumn; config.yColumn = yColumn;
  }
  if (kind === 'correlation') config.method = method;
  return config;
}

function useAnalysisForm(table: DataTable | null, initialKind: AnalysisKind) {
  const numeric = useMemo(() => numericColumns(table), [table]);
  const defaultGroup = useMemo(() => suggestedGroupColumn(table, numeric), [table, numeric]);
  const [kind, setKind] = useState<AnalysisKind>(initialKind);
  const [groupPick, setGroupPick] = useState<string | null>(null);
  const [firstGroupPick, setFirstGroupPick] = useState<string | null>(null);
  const [secondGroupPick, setSecondGroupPick] = useState<string | null>(null);
  const [valuePick, setValuePick] = useState<string | null>(null);
  const [xPick, setXPick] = useState<string | null>(null);
  const [yPick, setYPick] = useState<string | null>(null);
  const [variance, setVariance] = useState<VarianceChoice>('auto');
  const [method, setMethod] = useState<CorrelationMethod>('pearson');
  const [confidence, setConfidence] = useState<number>(95);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState('');

  const columns = resolveColumns({ table, numeric, defaultGroup, picks: { group: groupPick, value: valuePick, x: xPick, y: yPick } });
  const groups = useMemo(() => groupValues(table, columns.groupColumn, columns.valueColumn), [table, columns.groupColumn, columns.valueColumn]);
  const firstGroup = pickAllowed(firstGroupPick, groups, groups[0] ?? '');
  const secondChoices = groups.filter((group) => group !== firstGroup);
  const secondGroup = pickAllowed(secondGroupPick, secondChoices, secondChoices[0] ?? '');
  const presentation = useMemo(() => (result ? buildAnalysisPresentation(result) : null), [result]);

  const clear = () => { setResult(null); setError(''); };
  const choose = (action: () => void) => { clear(); action(); };
  const chooseKind = (next: AnalysisKind) => choose(() => setKind(next));
  const chooseGroup = (name: string) => choose(() => { setGroupPick(name); setFirstGroupPick(null); setSecondGroupPick(null); });
  const chooseFirstGroup = (name: string) => choose(() => setFirstGroupPick(name));
  const chooseSecondGroup = (name: string) => choose(() => setSecondGroupPick(name));
  const chooseValue = (name: string) => choose(() => { setValuePick(name); setFirstGroupPick(null); setSecondGroupPick(null); });
  const chooseX = (name: string) => choose(() => setXPick(name));
  const chooseY = (name: string) => choose(() => setYPick(name));
  const chooseVariance = (next: VarianceChoice) => choose(() => setVariance(next));
  const chooseMethod = (next: CorrelationMethod) => choose(() => setMethod(next));
  const chooseConfidence = (level: number) => choose(() => setConfidence(level));

  const run = () => {
    if (!table) return;
    clear();
    const config = buildAnalysisConfig({ kind, confidence, variance, method, ...columns, firstGroup, secondGroup });
    const outcome: AnalysisOutcome = analyzeTable(table, config);
    if (!outcome.ok) { setError(outcome.error); return; }
    setResult(outcome.result);
  };

  const needsGroup = kind === 'two-sample' || kind === 'anova';
  const needsPair = kind === 'paired' || kind === 'correlation';
  return {
    numeric, kind, ...columns, groups, firstGroup, secondGroup, variance, method, confidence, presentation, error, needsGroup, needsPair,
    missingColumns: needsPair && (!columns.xColumn || !columns.yColumn),
    chooseKind, chooseGroup, chooseFirstGroup, chooseSecondGroup, chooseValue, chooseX, chooseY, chooseVariance,
    chooseMethod, chooseConfidence, run,
  };
}

interface Props {
  table: DataTable | null;
  testIDPrefix?: string;
  initialKind?: AnalysisKind;
}

/** Shared analysis panel: choose a test, run it on the parsed table, and render the shared report. */
export const StatisticsAnalysisPanel: React.FC<Props> = ({ table, testIDPrefix = 'stats', initialKind = 'two-sample' }) => {
  const { colors } = useTheme();
  const prefix = testIDPrefix;
  const form = useAnalysisForm(table, initialKind);
  const {
    numeric, kind, groupColumn, valueColumn, xColumn, yColumn, groups, firstGroup, secondGroup, variance, method,
    confidence, presentation, error, needsGroup, needsPair, missingColumns, chooseKind, chooseGroup, chooseFirstGroup,
    chooseSecondGroup, chooseValue, chooseX, chooseY, chooseVariance, chooseMethod, chooseConfidence, run,
  } = form;

  if (!table || !table.rows.length || !table.columns.length) {
    return (
      <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`${prefix}-analysis-panel`}>
        <Text style={[styles.label, { color: colors.text }]}>ANALYSIS</Text>
        <Text style={[styles.hint, { color: colors.textSecondary }]}>Load a data table first. Then choose a summary, group test, paired test, correlation or ANOVA.</Text>
      </View>
    );
  }

  return (
    <View style={styles.root} testID={`${prefix}-analysis-panel`}>
      <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
        <Text style={[styles.label, { color: colors.text }]}>ANALYSIS TYPE</Text>
        <View style={styles.chips}>
          {KINDS.map((item) => (
            <Chip key={item.id} label={item.label} selected={kind === item.id} onPress={() => chooseKind(item.id)}
              testID={`${prefix}-analysis-kind-${item.id}`} />
          ))}
        </View>
        {kind === 'descriptive' && (
          <Text style={[styles.hint, { color: colors.textSecondary }]}>Summarizes every numeric column. No hypothesis test is run.</Text>
        )}
        {needsGroup && (
          <>
            <ChipRow label="GROUP COLUMN">
              {table.columns.map((column) => (
                <Chip key={column} label={column} selected={groupColumn === column} onPress={() => chooseGroup(column)}
                  testID={`${prefix}-analysis-group-${column}`} />
              ))}
            </ChipRow>
            {kind === 'two-sample' && groups.length > 2 && (
              <>
                <ChipRow label="FIRST GROUP TO COMPARE">
                  {groups.map((group) => (
                    <Chip key={group} label={group} selected={firstGroup === group} onPress={() => chooseFirstGroup(group)}
                      testID={`${prefix}-analysis-first-group-${group}`} />
                  ))}
                </ChipRow>
                <ChipRow label="SECOND GROUP TO COMPARE">
                  {groups.filter((group) => group !== firstGroup).map((group) => (
                    <Chip key={group} label={group} selected={secondGroup === group} onPress={() => chooseSecondGroup(group)}
                      testID={`${prefix}-analysis-second-group-${group}`} />
                  ))}
                </ChipRow>
              </>
            )}
            <ChipRow label="VALUE COLUMN">
              {numeric.map((column) => (
                <Chip key={column} label={column} selected={valueColumn === column} onPress={() => chooseValue(column)}
                  testID={`${prefix}-analysis-value-${column}`} />
              ))}
            </ChipRow>
            <ChipRow label="VARIANCE CHOICE">
              {VARIANCES.map((item) => (
                <Chip key={item.id} label={item.label} selected={variance === item.id} onPress={() => chooseVariance(item.id)}
                  testID={`${prefix}-analysis-variance-${item.id}`} />
              ))}
            </ChipRow>
            {!numeric.length && <Text style={[styles.error, { color: colors.error }]}>This table needs a numeric value column.</Text>}
          </>
        )}
        {needsPair && (
          <>
            <ChipRow label={kind === 'paired' ? 'FIRST COLUMN (BEFORE)' : 'X COLUMN'}>
              {numeric.map((column) => (
                <Chip key={column} label={column} selected={xColumn === column} onPress={() => chooseX(column)}
                  testID={`${prefix}-analysis-x-${column}`} />
              ))}
            </ChipRow>
            <ChipRow label={kind === 'paired' ? 'SECOND COLUMN (AFTER)' : 'Y COLUMN'}>
              {numeric.map((column) => (
                <Chip key={column} label={column} selected={yColumn === column} onPress={() => chooseY(column)}
                  testID={`${prefix}-analysis-y-${column}`} />
              ))}
            </ChipRow>
            {missingColumns && <Text style={[styles.error, { color: colors.error }]}>This analysis needs two different numeric columns.</Text>}
          </>
        )}
        {kind === 'correlation' && (
          <ChipRow label="CORRELATION METHOD">
            {METHODS.map((item) => (
              <Chip key={item.id} label={item.label} selected={method === item.id} onPress={() => chooseMethod(item.id)}
                testID={`${prefix}-analysis-method-${item.id}`} />
            ))}
          </ChipRow>
        )}
        <ChipRow label="CONFIDENCE LEVEL">
          {CONFIDENCES.map((level) => (
            <Chip key={level} label={`${level}%`} selected={confidence === level} onPress={() => chooseConfidence(level)}
              testID={`${prefix}-analysis-confidence-${level}`} />
          ))}
        </ChipRow>
      </View>

      <Button
        title="Run analysis" onPress={run} disabled={missingColumns || !numeric.length}
        icon={<Icon name="play" size={16} color={colors.text} />}
        testID={`${prefix}-analysis-run`}
      />
      {!!error && <Text style={[styles.error, { color: colors.error }]} testID={`${prefix}-analysis-error`}>{error}</Text>}
      {presentation && <AnalysisReport presentation={presentation} testIDPrefix={prefix} />}
    </View>
  );
};

const styles = StyleSheet.create({
  root: { gap: SPACING.md },
  card: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, gap: SPACING.sm },
  group: { gap: SPACING.xs },
  label: { ...TYPOGRAPHY.label },
  hint: { ...TYPOGRAPHY.bodySmall },
  error: { ...TYPOGRAPHY.bodySmall },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  chip: { minHeight: SIZES.touchTarget, justifyContent: 'center', paddingHorizontal: SPACING.md, borderWidth: 1, borderRadius: 18 },
  chipText: { ...TYPOGRAPHY.bodySmall },
});

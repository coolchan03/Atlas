/** Test tab: choose the target, features, time split and costs, then run the locked protocol. */
import React, { useState } from 'react';
import { ScrollView, Switch, Text, View } from 'react-native';
import { useTheme } from '../../theme';
import { useHypothesisStore } from '../store';
import { numericColumns } from '../dataset';
import { defaultEvalConfig, protocolChanged } from '../protocol';
import { BASELINE_LABELS } from '../templates';
import type { EvalConfig } from '../types';
import { ActionButton, ChipPicker, LabeledInput, Notice, parseNumberInput } from './controls';
import { createHypothesisStyles } from './theme';

const numericField = (field: { id: string; label: string; hint: string; value: number; onChange: (value: number) => void }) => field;

export const TestTab: React.FC<{ onRan: () => void }> = ({ onRan }) => {
  const { colors } = useTheme();
  const styles = createHypothesisStyles(colors);
  const dataset = useHypothesisStore((s) => s.dataset);
  const protocol = useHypothesisStore((s) => s.protocol);
  const draft = useHypothesisStore((s) => s.draft);
  const config = useHypothesisStore((s) => s.config);
  const setConfig = useHypothesisStore((s) => s.setConfig);
  const runEvaluation = useHypothesisStore((s) => s.runEvaluation);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  if (!dataset) {
    return (
      <ScrollView contentContainerStyle={styles.content} testID="hypothesis-test-tab">
        <Text style={styles.pageTitle}>Test the protocol</Text>
        <Text style={styles.small}>Import a CSV file first. Then choose the target, features and time split here.</Text>
      </ScrollView>
    );
  }
  const effective = config ?? defaultEvalConfig(dataset, protocol?.baseline ?? draft.baseline);
  const numeric = numericColumns(dataset);
  const dateColumns = dataset.columns.filter((c) => c.type === 'date').map((c) => c.name);
  const targetChoices = numeric.map((name) => ({ id: name, label: name }));
  const featureChoices = numeric.filter((name) => name !== effective.target).map((name) => ({ id: name, label: name }));
  const dateChoices = [{ id: '__none', label: 'None (file order)' }, ...dateColumns.map((name) => ({ id: name, label: name }))];
  const availabilityChoices = dateChoices;
  const update = (patch: Partial<EvalConfig>): void => { setError(''); setConfig({ ...effective, ...patch }); };
  const locked = !!protocol && !protocolChanged(draft, protocol);
  const baseline = protocol?.baseline ?? effective.baseline;

  const onRun = (): void => {
    setError(''); setNotice('');
    const result = runEvaluation();
    if (!result.ok) { setError(result.error ?? 'The test could not run.'); return; }
    setNotice('Test complete. The report was saved on this device.');
    onRan();
  };

  const fields = [
    numericField({ id: 'train', label: 'Train share', hint: 'Fraction of rows used to fit, from 0.1 to 0.9. For example 0.6.', value: effective.trainFraction, onChange: (v) => update({ trainFraction: v }) }),
    numericField({ id: 'validation', label: 'Validation share', hint: 'Fraction between train and holdout, for example 0.2. Must leave at least 2 holdout rows.', value: effective.validationFraction, onChange: (v) => update({ validationFraction: v }) }),
    numericField({ id: 'ma', label: 'Moving average window', hint: 'Used only by the moving average baseline.', value: effective.movingAverageWindow, onChange: (v) => update({ movingAverageWindow: Math.round(v) }) }),
    numericField({ id: 'ridge', label: 'Ridge penalty', hint: 'Used by ridge and logistic models. Larger values shrink coefficients more.', value: effective.ridgeAlpha, onChange: (v) => update({ ridgeAlpha: v }) }),
    numericField({ id: 'cost', label: 'Costs (basis points)', hint: 'Paper backtest cost on each position change. 100 bps is 1%.', value: effective.costBps, onChange: (v) => update({ costBps: v }) }),
    numericField({ id: 'slip', label: 'Slippage (basis points)', hint: 'Extra paper backtest cost on each position change.', value: effective.slippageBps, onChange: (v) => update({ slippageBps: v }) }),
  ];

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" testID="hypothesis-test-tab">
      <Text style={styles.pageTitle}>Test on your data</Text>
      <Text style={styles.small}>
        Rows stay in date order. Train comes first, then validation, then holdout. Walk-forward retraining fits on
        earlier rows only. Rows with missing values are left out and counted. Future-looking feature names and rows
        released after their prediction date are refused.
      </Text>
      <View style={styles.banner}>
        <Text style={styles.body}>Baseline from the locked protocol: {BASELINE_LABELS[baseline]}</Text>
        {!protocol && <Text style={styles.small}>Lock the protocol first. You can still choose columns and settings now.</Text>}
        {!!protocol && !locked && <Text style={styles.small}>The protocol text changed. Lock the new revision on the Protocol tab before testing.</Text>}
      </View>
      <ChipPicker
        label="Target column"
        options={targetChoices}
        selected={[effective.target]}
        onToggle={(id) => update({ target: id, features: effective.features.filter((name) => name !== id) })}
        testIDPrefix="hypothesis-target"
        single
      />
      <ChipPicker
        label="Feature columns"
        options={featureChoices}
        selected={effective.features}
        onToggle={(id) => update({ features: effective.features.includes(id) ? effective.features.filter((name) => name !== id) : [...effective.features, id] })}
        testIDPrefix="hypothesis-feature"
      />
      <ChipPicker
        label="Time column"
        options={dateChoices}
        selected={[effective.dateColumn ?? '__none']}
        onToggle={(id) => { const next: Partial<EvalConfig> = { dateColumn: id === '__none' ? undefined : id }; if (id === '__none') next.availabilityColumn = undefined; update(next); }}
        testIDPrefix="hypothesis-date"
        single
      />
      <ChipPicker
        label="Availability column (optional)"
        options={availabilityChoices}
        selected={[effective.availabilityColumn ?? '__none']}
        onToggle={(id) => update({ availabilityColumn: id === '__none' ? undefined : id })}
        testIDPrefix="hypothesis-availability"
        single
      />
      <View style={styles.card}>
        <Text style={styles.label}>Walk-forward retraining</Text>
        <Text style={styles.small}>Refit on earlier rows before each block of validation and holdout rows. Recommended.</Text>
        <Switch
          value={effective.walkForward}
          onValueChange={(value) => update({ walkForward: value })}
          accessibilityLabel="Walk-forward retraining"
          testID="hypothesis-walk-forward"
        />
      </View>
      {fields.map((field) => (
        <LabeledInput
          key={field.id}
          label={field.label}
          hint={field.hint}
          value={String(field.value)}
          onChangeText={(raw) => field.onChange(parseNumberInput(raw, field.value))}
          keyboardType="decimal-pad"
          testID={`hypothesis-config-${field.id}`}
        />
      ))}
      <ActionButton label={protocol ? 'Run test and save report' : 'Lock the protocol before testing'} onPress={onRun} disabled={!protocol} primary testID="hypothesis-run" />
      <Notice text={error} tone="error" testID="hypothesis-test-error" />
      <Notice text={notice} tone="success" testID="hypothesis-test-notice" />
    </ScrollView>
  );
};

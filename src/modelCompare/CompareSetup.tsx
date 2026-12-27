/** Setup half of the manual comparison: two model pickers, the fixed prompt list, an optional custom prompt and run controls. */
import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ModelPicker } from './ModelPicker';
import { MAX_FIXTURES, canAddCustomFixture, describeCheck } from './fixtures';
import type { ModelPair } from './models';
import type { CompareFixture, CompareModel } from './types';

export interface CompareSetupProps {
  models: CompareModel[];
  pair: ModelPair;
  busy: boolean;
  fixtures: CompareFixture[];
  selectedIds: string[];
  customTitle: string;
  customPrompt: string;
  customExpected: string;
  readyToRun: boolean;
  hasSelectedFixtures: boolean;
  showPickHint: boolean;
  progressText: string | null;
  onPick: (side: 'a' | 'b', id: string) => void;
  onToggleFixture: (id: string) => void;
  onAddCustom: () => void;
  onRemoveCustom: (id: string) => void;
  onCustomTitle: (value: string) => void;
  onCustomPrompt: (value: string) => void;
  onCustomExpected: (value: string) => void;
  onRun: () => void;
  onCancel: () => void;
}

const PickCard: React.FC<Pick<CompareSetupProps, 'models' | 'pair' | 'busy' | 'onPick'>> = ({ models, pair, busy, onPick }) => {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const stacked = width < 560;
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text style={[styles.sectionTitle, { color: colors.text }]}>1. Pick two models</Text>
      <Text style={[styles.hint, { color: colors.textMuted }]}>Choose a different installed model for each side. The same model cannot be on both sides.</Text>
      <View style={[styles.pickRow, stacked && styles.pickCol]}>
        <ModelPicker side="a" title="Model A" models={models} selectedId={pair.a} disabled={busy} stacked={stacked} onPick={(id) => onPick('a', id)} />
        <ModelPicker side="b" title="Model B" models={models} selectedId={pair.b} disabled={busy} stacked={stacked} onPick={(id) => onPick('b', id)} />
      </View>
    </View>
  );
};

const FixtureList: React.FC<Pick<CompareSetupProps, 'fixtures' | 'selectedIds' | 'busy' | 'onToggleFixture' | 'onRemoveCustom'>> = ({ fixtures, selectedIds, busy, onToggleFixture, onRemoveCustom }) => {
  const { colors } = useTheme();
  return (
    <>
      {fixtures.map((fixture) => {
        const checked = selectedIds.includes(fixture.id);
        return (
          <View key={fixture.id} style={styles.fixtureRow}>
            <TouchableOpacity
              style={[styles.fixtureToggle, { borderColor: checked ? colors.primary : colors.border }]}
              onPress={() => onToggleFixture(fixture.id)}
              disabled={busy}
              accessibilityRole="checkbox"
              accessibilityState={{ checked, disabled: busy }}
              accessibilityLabel={`${fixture.title}: ${describeCheck(fixture.check)}`}
              testID={`compare-toggle-${fixture.id}`}
            >
              <Icon name={checked ? 'check-square' : 'square'} size={20} color={checked ? colors.primary : colors.textMuted} />
              <View style={styles.fixtureBody}>
                <Text style={[styles.fixtureTitle, { color: colors.text }]}>{fixture.title}</Text>
                <Text style={[styles.hint, { color: colors.textMuted }]}>{describeCheck(fixture.check)}</Text>
              </View>
            </TouchableOpacity>
            {!fixture.builtIn && (
              <TouchableOpacity style={styles.iconBtn} onPress={() => onRemoveCustom(fixture.id)} disabled={busy} accessibilityRole="button" accessibilityLabel={`Remove prompt ${fixture.title}`} testID={`compare-remove-${fixture.id}`}>
                <Icon name="trash-2" size={18} color={colors.textSecondary} />
              </TouchableOpacity>
            )}
          </View>
        );
      })}
    </>
  );
};

const PromptCard: React.FC<Pick<CompareSetupProps, 'fixtures' | 'selectedIds' | 'busy' | 'customTitle' | 'customPrompt' | 'customExpected' | 'onToggleFixture' | 'onAddCustom' | 'onRemoveCustom' | 'onCustomTitle' | 'onCustomPrompt' | 'onCustomExpected'>> = (props) => {
  const { colors } = useTheme();
  const { fixtures, busy, customTitle, customPrompt, customExpected } = props;
  const canAdd = canAddCustomFixture(fixtures, customPrompt) && !busy;
  const inputStyle = [styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }];
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text style={[styles.sectionTitle, { color: colors.text }]}>2. Test prompts</Text>
      <Text style={[styles.hint, { color: colors.textMuted }]}>Fixed prompts check a short fact, arithmetic, logic, a JSON format and a structured tool call. Open answers stay manual.</Text>
      <FixtureList fixtures={fixtures} selectedIds={props.selectedIds} busy={busy} onToggleFixture={props.onToggleFixture} onRemoveCustom={props.onRemoveCustom} />
      <Text style={[styles.subTitle, { color: colors.text }]}>Add your own prompt (optional)</Text>
      <TextInput style={inputStyle} value={customTitle} onChangeText={props.onCustomTitle} placeholder="Title, such as My finance check" placeholderTextColor={colors.textMuted} accessibilityLabel="Custom prompt title" maxLength={60} editable={!busy} testID="compare-custom-title" />
      <TextInput style={[...inputStyle, styles.inputTall]} value={customPrompt} onChangeText={props.onCustomPrompt} placeholder="Prompt to send to both models" placeholderTextColor={colors.textMuted} accessibilityLabel="Custom prompt text" multiline maxLength={1000} editable={!busy} testID="compare-custom-prompt" />
      <TextInput style={inputStyle} value={customExpected} onChangeText={props.onCustomExpected} placeholder="Expected phrase (leave blank for manual review)" placeholderTextColor={colors.textMuted} accessibilityLabel="Expected phrase, optional" maxLength={120} editable={!busy} testID="compare-custom-expected" />
      <TouchableOpacity style={[styles.secondaryBtn, { borderColor: colors.border }, !canAdd && styles.disabled]} onPress={props.onAddCustom} disabled={!canAdd} accessibilityRole="button" accessibilityLabel="Add my prompt" testID="compare-add-fixture">
        <Text style={[styles.secondaryText, { color: colors.text }]}>Add my prompt</Text>
      </TouchableOpacity>
      {fixtures.length >= MAX_FIXTURES
        ? <Text style={[styles.hint, { color: colors.textMuted }]} testID="compare-custom-limit">{`You have the maximum of ${MAX_FIXTURES} prompts. Remove a custom prompt to add another.`}</Text>
        : !customPrompt.trim() && !busy
          ? <Text style={[styles.hint, { color: colors.textMuted }]}>Type a prompt to turn on Add my prompt.</Text>
          : null}
    </View>
  );
};

const RunRow: React.FC<Pick<CompareSetupProps, 'busy' | 'readyToRun' | 'hasSelectedFixtures' | 'showPickHint' | 'progressText' | 'onRun' | 'onCancel'>> = ({ busy, readyToRun, hasSelectedFixtures, showPickHint, progressText, onRun, onCancel }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.runWrap}>
      <View style={styles.runRow}>
        <TouchableOpacity style={[styles.runBtn, { backgroundColor: colors.primary }, !readyToRun && styles.disabled]} onPress={onRun} disabled={!readyToRun} accessibilityRole="button" accessibilityState={{ disabled: !readyToRun, busy }} accessibilityLabel="Run comparison" testID="compare-run">
          {busy ? <ActivityIndicator size="small" color={colors.surface} /> : <Icon name="play" size={18} color={colors.surface} />}
          <Text style={[styles.runText, { color: colors.surface }]}>{busy ? 'Comparing...' : 'Run comparison'}</Text>
        </TouchableOpacity>
        {busy && (
          <TouchableOpacity style={[styles.secondaryBtn, { borderColor: colors.error }]} onPress={onCancel} accessibilityRole="button" accessibilityLabel="Stop comparison" testID="compare-cancel">
            <Text style={[styles.secondaryText, { color: colors.error }]}>Stop</Text>
          </TouchableOpacity>
        )}
      </View>
      {!!progressText && <Text style={[styles.status, { color: colors.textSecondary }]} testID="compare-progress">{progressText}</Text>}
      {!hasSelectedFixtures && <Text style={[styles.hint, { color: colors.textSecondary }]} testID="compare-no-fixtures">Choose at least one test prompt to run.</Text>}
      {showPickHint && <Text style={[styles.hint, { color: colors.textMuted }]}>Pick Model A and Model B to turn on the run button.</Text>}
    </View>
  );
};

/** Complete setup before a run. Every control is at least 48dp high and has a TalkBack label. */
export const CompareSetup: React.FC<CompareSetupProps> = (props) => (
  <>
    <PickCard models={props.models} pair={props.pair} busy={props.busy} onPick={props.onPick} />
    <PromptCard
      fixtures={props.fixtures} selectedIds={props.selectedIds} busy={props.busy}
      customTitle={props.customTitle} customPrompt={props.customPrompt} customExpected={props.customExpected}
      onToggleFixture={props.onToggleFixture} onAddCustom={props.onAddCustom} onRemoveCustom={props.onRemoveCustom}
      onCustomTitle={props.onCustomTitle} onCustomPrompt={props.onCustomPrompt} onCustomExpected={props.onCustomExpected}
    />
    <RunRow busy={props.busy} readyToRun={props.readyToRun} hasSelectedFixtures={props.hasSelectedFixtures} showPickHint={props.showPickHint} progressText={props.progressText} onRun={props.onRun} onCancel={props.onCancel} />
  </>
);

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 12, padding: SPACING.md, gap: SPACING.sm },
  sectionTitle: { ...TYPOGRAPHY.h3, fontWeight: '400' },
  subTitle: { ...TYPOGRAPHY.body, fontWeight: '400', marginTop: SPACING.xs },
  hint: { ...TYPOGRAPHY.bodySmall },
  pickRow: { flexDirection: 'row', gap: SPACING.sm, alignItems: 'stretch' },
  pickCol: { flexDirection: 'column' },
  fixtureRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  fixtureToggle: { flex: 1, minHeight: 48, borderWidth: 1, borderRadius: 10, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  fixtureBody: { flex: 1, minWidth: 0 },
  fixtureTitle: { ...TYPOGRAPHY.body, fontWeight: '400' },
  iconBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 10, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, ...TYPOGRAPHY.body },
  inputTall: { minHeight: 84, textAlignVertical: 'top' },
  secondaryBtn: { minHeight: 48, borderWidth: 1, borderRadius: 10, paddingHorizontal: SPACING.md, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { ...TYPOGRAPHY.body, fontWeight: '400' },
  runWrap: { gap: SPACING.xs },
  runRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, flexWrap: 'wrap' },
  runBtn: { minHeight: 48, borderRadius: 10, paddingHorizontal: SPACING.lg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACING.sm },
  runText: { ...TYPOGRAPHY.body, fontWeight: '400' },
  disabled: { opacity: 0.45 },
  status: { ...TYPOGRAPHY.bodySmall },
});

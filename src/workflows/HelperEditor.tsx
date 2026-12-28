import { logIgnored } from '../utils/logIgnored';
import React, { useState } from 'react';
import { Alert, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components';
import { Shell } from './WorkflowViews';
import { parseSteps, useCustomHelpers, type CustomHelper } from './customHelpers';
import { EXAMPLE_HELPERS } from './exampleHelpers';
import { planJob } from './planner';
import { Select } from '../components/Select';
import { findRequiredTools } from './skillStepTools';

const CALC_EXAMPLE = 'calc: Total | {Price} * {Qty}';
const EXAMPLE = 'field: Tone | Friendly, Formal\nfield: Names to include\nask: Keep it short? | Yes, No\nai: Write the reply in that tone, using the names.\nai: Check the reply for anything missing and fix it.';

/* eslint-disable complexity -- The helper editor keeps the step preview, plan, draft option, save and run controls together. */
/** Write your own multi-step helper: a name and one step per line. The AI can also draft the steps from a plain description. */
export const HelperEditor: React.FC<{ helper: CustomHelper | null; onClose: () => void; /** Called with the helper's job id after "Save and run". */ onRun?: (jobId: string) => void }> = ({ helper, onClose, onRun }) => {
  const { colors } = useTheme();
  const [title, setTitle] = useState(helper?.title ?? '');
  const [summary, setSummary] = useState(helper?.summary ?? '');
  const [help, setHelp] = useState(helper?.help ?? '');
  const [steps, setSteps] = useState(helper?.steps ?? '');
  const [idea, setIdea] = useState('');
  const [busy, setBusy] = useState(false);
  const [keepDrafts, setKeepDrafts] = useState(helper?.keepDrafts === true);
  const parsed = parseSteps(steps);
  const helperTools = helper?.tools ?? [];
  const previewTextOnly = helper?.textOnly === true
    || (parsed.steps.some((s) => s.kind === 'ai') && parsed.steps.filter((s) => s.kind === 'ai').every((s) => findRequiredTools(s.text, helperTools).length === 0));
  const problems = steps.trim() ? parsed.errors : [];
  const input = ({ value, set, placeholder, testID, tall = false }: { value: string; set: (v: string) => void; placeholder: string; testID: string; tall?: boolean }) => (
    <TextInput style={[styles.input, tall && styles.tall, { color: colors.text, borderColor: colors.border }]} value={value} onChangeText={set} placeholder={placeholder}
      placeholderTextColor={colors.textMuted} multiline={tall} textAlignVertical={tall ? 'top' : 'center'} testID={testID} />
  );
  const draft = async () => {
    setBusy(true);
    try { setSteps(await planJob(idea)); if (!title.trim()) setTitle(idea.trim().slice(0, 40)); }
    catch (e) { Alert.alert('Could not plan the steps', String((e as Error)?.message || e)); } finally { setBusy(false); }
  };
  // Saving an edit makes the helper the person's own: it no longer says "made by the AI" and no longer counts toward the AI's limit.
  const save = (thenRun = false) => {
    const id = helper?.id ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const preserved = helper ? {
      madeByAi: helper.madeByAi, resources: helper.resources, tools: helper.tools, textOnly: helper.textOnly,
      sourceRanges: helper.sourceRanges, sourceLength: helper.sourceLength, examplesSkipped: helper.examplesSkipped, skillName: helper.skillName,
    } : {};
    useCustomHelpers.getState().save({ ...preserved, id, title: title.trim(), summary: summary.trim(), help: help.trim(), steps: steps.trim(), keepDrafts });
    if (thenRun && onRun) onRun(`custom-${id}`); else onClose();
  };
  return (
    <Shell title={helper ? 'Edit helper' : 'Make your own helper'} onBack={onClose}>
      <Text style={[styles.note, { color: colors.textSecondary }]}>A helper is a name plus steps, one per line, done in order; each step can use the results of the ones before it. Just number them: 1. Do this, 2. Then this, 3. Finally this. Other kinds of line: field: (asked first), ask: (a choice part-way, with choices after a |) or calc: (an exact calculation, for example {CALC_EXAMPLE}). The last result is shown for your approval, then saved as a note.</Text>
      {!helper && <Select label="Start from an example" options={EXAMPLE_HELPERS.map((x) => ({ id: x.id, label: x.title, hint: x.summary }))} summary="Split the bill, loan payment, recipe scaler..." testID="helper-example"
        onChange={(id) => { const x = EXAMPLE_HELPERS.find((e) => e.id === id); if (x) { setTitle(x.title); setSummary(x.summary); setHelp(x.help); setSteps(x.steps); } }} />}
      {input({ value: title, set: setTitle, placeholder: 'Name, for example: Reply writer', testID: 'helper-title' })}
      {input({ value: summary, set: setSummary, placeholder: 'One line about what it does (optional)', testID: 'helper-summary' })}
      {input({ value: help, set: setHelp, placeholder: 'What to paste or type when it starts (optional)', testID: 'helper-help' })}
      {input({ value: steps, set: setSteps, placeholder: EXAMPLE, testID: 'helper-steps', tall: true })}
      {problems.map((p, i) => <Text key={`${i}-${p}`} style={{ color: colors.error }}>{p}</Text>)}
      <Text style={[styles.note, { color: colors.textSecondary }]}>Tool workshop: text: Label | count, dedupe, sort, trim, json-check or numbers. Compare two earlier fields with text: Changes | compare | Before | After. Branch with when: Mode | Detailed | ai: Explain the details.</Text>
      {parsed.steps.length > 0 && <Text style={[styles.note, { color: colors.textSecondary }]} testID="helper-preview-title">Step preview ({parsed.steps.length})</Text>}
      {parsed.steps.map((s, i) => {
        const stepTools = s.kind === 'ai' ? findRequiredTools(s.text, helperTools) : [];
        const label = s.kind === 'ai' ? (stepTools.length ? ` [tools: ${stepTools.join(', ')}]` : ' [text-only]') : '';
        return <Text key={i} style={[styles.note, { color: colors.text }]} testID={`helper-preview-step-${i}`}>{i + 1}. {s.kind.toUpperCase()}{s.condition ? ` if ${parsed.fields.find(f => f.id === s.condition?.field)?.label} = ${s.condition.equals}` : ''}{label}: {s.text}</Text>;
      })}
      {parsed.ambiguous && <Text style={[styles.note, { color: colors.textSecondary }]} testID="helper-preview-ambiguous">This helper has {parsed.steps.length} steps or a long instruction. Every instruction is kept, and the run stops in bounded batches of 12 so you can review each batch.</Text>}
      {previewTextOnly ? <Text style={[styles.note, { color: colors.textSecondary }]} testID="helper-text-only">Text-only instructions: the model follows them as guidance; no app tool or script is run.</Text> : null}
      {!!helperTools.length && <Text style={[styles.note, { color: colors.textSecondary }]} testID="helper-tools">Uses app tools through the real tool executor: {helperTools.join(', ')}.</Text>}
      {!!helper?.sourceRanges?.length && <Text style={[styles.note, { color: colors.textSecondary }]} testID="helper-source-ranges">Source ranges kept: {helper.sourceRanges.length} of {helper.sourceLength ?? '?'} characters.</Text>}
      {parsed.steps.length > 0 && <Text style={[styles.note, { color: colors.textSecondary }]}>Then review and approve the result before saving.</Text>}
      <View style={styles.row}>
        <Text style={[styles.note, styles.grow, { color: colors.text }]}>Keep every intermediate draft in the saved note (off: only the approved final output is saved)</Text>
        <Switch value={keepDrafts} onValueChange={setKeepDrafts} testID="helper-keep-drafts" accessibilityLabel="Keep intermediate drafts" />
      </View>
      <Text style={[styles.note, { color: colors.textSecondary }]}>A big job works best in small steps. Say what you want done, and the AI plans two to six short steps for you to read and change. Each step is done on its own, so a small AI is not overloaded.</Text>
      {input({ value: idea, set: setIdea, placeholder: 'For example: turn my rough notes into a polite email', testID: 'helper-idea' })}
      <View style={styles.row}>
        <Button title={busy ? 'Planning…' : 'Plan it for me'} variant="outline" onPress={() => draft().catch(logIgnored('draft()'))} disabled={busy || idea.trim().length < 8} testID="helper-draft" />
        <Button title="Save" onPress={() => save()} disabled={!title.trim() || !steps.trim() || problems.length > 0} testID="helper-save" />
        {!!onRun && <Button title="Save and run" onPress={() => save(true)} disabled={!title.trim() || !steps.trim() || problems.length > 0} testID="helper-save-run" />}
        {!!helper && <Button title="Delete" variant="outline" onPress={() => Alert.alert('Delete this helper?', helper.title, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => { useCustomHelpers.getState().remove(helper.id); onClose(); } }])} testID="helper-delete" />}
      </View>
    </Shell>
  );
};

const styles = StyleSheet.create({
  note: { ...TYPOGRAPHY.bodySmall },
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm },
  tall: { minHeight: SPACING.xxl * 5 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  grow: { flex: 1 },
});

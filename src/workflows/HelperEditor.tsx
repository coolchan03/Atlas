import { logIgnored } from '../utils/logIgnored';
import React, { useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components';
import { Shell } from './WorkflowViews';
import { parseSteps, useCustomHelpers, type CustomHelper } from './customHelpers';
import { EXAMPLE_HELPERS } from './exampleHelpers';
import { planJob } from './planner';
import { Select } from '../components/Select';

const CALC_EXAMPLE = 'calc: Total | {Price} * {Qty}';
const EXAMPLE = 'field: Tone | Friendly, Formal\nfield: Names to include\nask: Keep it short? | Yes, No\nai: Write the reply in that tone, using the names.\nai: Check the reply for anything missing and fix it.';

/** Write your own multi-step helper: a name and one step per line. The AI can also draft the steps from a plain description. */
export const HelperEditor: React.FC<{ helper: CustomHelper | null; onClose: () => void; /** Called with the helper's job id after "Save and run". */ onRun?: (jobId: string) => void }> = ({ helper, onClose, onRun }) => {
  const { colors } = useTheme();
  const [title, setTitle] = useState(helper?.title ?? '');
  const [summary, setSummary] = useState(helper?.summary ?? '');
  const [help, setHelp] = useState(helper?.help ?? '');
  const [steps, setSteps] = useState(helper?.steps ?? '');
  const [idea, setIdea] = useState('');
  const [busy, setBusy] = useState(false);
  const parsed = parseSteps(steps);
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
    useCustomHelpers.getState().save({ id, title: title.trim(), summary: summary.trim(), help: help.trim(), steps: steps.trim() });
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
      {parsed.steps.map((s, i) => <Text key={i} style={[styles.note, { color: colors.text }]}>{i + 1}. {s.kind.toUpperCase()}{s.condition ? ` if ${parsed.fields.find(f => f.id === s.condition?.field)?.label} = ${s.condition.equals}` : ''}: {s.text}</Text>)}
      {parsed.steps.length > 0 && <Text style={[styles.note, { color: colors.textSecondary }]}>Then review and approve the result before saving.</Text>}
      <Text style={[styles.note, { color: colors.textSecondary }]}>A big job works best in small steps. Say what you want done, and the AI plans two to six short steps for you to read and change. Each step is done on its own, so a small AI is not overloaded.</Text>
      {input({ value: idea, set: setIdea, placeholder: 'For example: turn my rough notes into a polite email', testID: 'helper-idea' })}
      <View style={styles.row}>
        <Button title={busy ? 'Planning...' : 'Plan it for me'} variant="outline" onPress={() => draft().catch(logIgnored('draft()'))} disabled={busy || idea.trim().length < 8} testID="helper-draft" />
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
});

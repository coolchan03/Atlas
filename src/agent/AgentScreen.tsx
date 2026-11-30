import React, { useRef, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ScreenHeader } from '../components/ScreenHeader';
import { callTool } from '../aitools/registry';
import { useArtifacts } from '../artifacts/store';
import { confirm } from '../atlasTools/deviceTools';
import { askShaped } from '../study/engine';
import { planJob } from '../workflows/planner';
import { addStep, counts, move, newPlan, parsePlanSteps, reword, setInclude, type AgentPlan, type AgentStep } from './plan';
import { runPlan } from './runner';

const TITLE = 'Agent: ';
const MARK: Record<AgentStep['status'], string> = { waiting: 'circle', running: 'loader', done: 'check-circle', skipped: 'minus-circle', failed: 'alert-circle' };
const loadPlan = (data: string): AgentPlan | null => { try { const p = JSON.parse(data); return Array.isArray(p?.steps) ? p : null; } catch { return null; } };

/**
 * Agent mode: say what you want done, see the plan with every step listed, switch steps off, reword or reorder them, then run the ones you
 * approved. Each step shows its status and result as it goes; a stopped or failed run resumes from the step that was not done.
 */
export const AgentScreen: React.FC = () => {
  const { colors } = useTheme();
  const artifacts = useArtifacts((s) => s.artifacts);
  const [goal, setGoal] = useState('');
  const [plan, setPlan] = useState<AgentPlan | null>(null);
  const [, setId] = useState<string | null>(null);
  const [planning, setPlanning] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [extra, setExtra] = useState('');
  const stop = useRef(false);
  const meta = { color: colors.textMuted, ...TYPOGRAPHY.meta };
  const text = { color: colors.text, ...TYPOGRAPHY.body };
  const field = [styles.input, { color: colors.text, borderColor: colors.border }];

  const save = (p: AgentPlan, at: string | null): string => {
    const store = useArtifacts.getState();
    if (at && store.get(at)) { store.update(at, { data: JSON.stringify(p) }); return at; }
    return store.create({ kind: 'other', title: `${TITLE}${p.goal.slice(0, 60)}`, data: JSON.stringify(p) }).id;
  };
  const change = (p: AgentPlan) => { setPlan(p); setId((cur) => save(p, cur)); };

  const makePlan = async () => {
    if (goal.trim().length < 6) { setError('Say what you want done in a few words.'); return; }
    setError(null); setPlanning(true);
    try {
      const steps = parsePlanSteps(await planJob(goal));
      if (steps.length < 2) throw new Error('The AI did not write a usable plan. Try again, or word the goal differently.');
      const p = newPlan(goal, steps);
      setPlan(p); setId(save(p, null));
    } catch (e) { setError(String((e as Error)?.message || e)); }
    setPlanning(false);
  };

  const run = async () => {
    if (!plan) return;
    stop.current = false; setRunning(true); setError(null);
    await runPlan(plan, { ask: (s, u, label) => askShaped(s, u, { label, maxTokens: 500 }), callTool, confirm, shouldStop: () => stop.current, onChange: change });
    setRunning(false);
  };

  const c = plan ? counts(plan) : null;
  const finished = !!plan && plan.state === 'done';
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Agent" />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {!plan ? (
          <>
            <Text style={meta}>Say what you want done. Atlas writes a plan and shows every step. Nothing runs until you press Run, and you can switch steps off, reword them or change their order first.</Text>
            <TextInput value={goal} onChangeText={setGoal} placeholder="For example: Turn my meeting notes into an email and a task list" placeholderTextColor={colors.textMuted} multiline style={field} testID="agent-goal" />
            <Button title="Make the plan" onPress={makePlan} disabled={planning} testID="agent-plan" />
            {planning && <View style={styles.row}><ActivityIndicator color={colors.primary} /><Text style={meta}>Planning...</Text></View>}
            {!!error && <Text style={{ color: colors.error, ...TYPOGRAPHY.bodySmall }} testID="agent-error">{error}</Text>}
            {artifacts.filter((a) => a.kind === 'other' && a.title.startsWith(TITLE)).map((a) => {
              const p = loadPlan(a.data);
              return p ? (
                <Card key={a.id} style={styles.gap} testID={`agent-past-${a.id}`}>
                  <TouchableOpacity onPress={() => { setPlan(p); setId(a.id); }} accessibilityRole="button"><Text style={text}>{p.goal}</Text><Text style={meta}>{counts(p).done} of {counts(p).total} steps done · {p.state}</Text></TouchableOpacity>
                  <TouchableOpacity onPress={() => Alert.alert('Delete this plan?', 'The plan and its results are removed.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => useArtifacts.getState().remove(a.id) }])} accessibilityRole="button" accessibilityLabel="Delete this plan"><Text style={{ color: colors.error, ...TYPOGRAPHY.bodySmall }}>Delete</Text></TouchableOpacity>
                </Card>
              ) : null;
            })}
          </>
        ) : (
          <>
            <Text style={text} testID="agent-goal-shown">{plan.goal}</Text>
            <Text style={meta} testID="agent-counts">{c!.done} of {c!.total} steps done{c!.skipped ? ` · ${c!.skipped} skipped` : ''}{c!.failed ? ` · ${c!.failed} failed` : ''}</Text>
            {plan.steps.map((s, i) => (
              <Card key={s.id} style={styles.gap} testID={`agent-step-${i}`}>
                <View style={styles.row}>
                  <Icon name={MARK[s.status]} size={18} color={s.status === 'failed' ? colors.error : s.status === 'done' ? colors.primary : colors.textMuted} testID={`agent-step-status-${i}`} accessibilityLabel={s.status} />
                  <Text style={[meta, styles.grow]}>Step {i + 1}</Text>
                  {!running && (s.status === 'waiting' || s.status === 'failed' || s.status === 'skipped') && (
                    <>
                      <TouchableOpacity onPress={() => change(move(plan, s.id, -1))} accessibilityRole="button" accessibilityLabel={`Move step ${i + 1} up`} testID={`agent-up-${i}`}><Icon name="arrow-up" size={18} color={colors.text} /></TouchableOpacity>
                      <TouchableOpacity onPress={() => change(move(plan, s.id, 1))} accessibilityRole="button" accessibilityLabel={`Move step ${i + 1} down`} testID={`agent-down-${i}`}><Icon name="arrow-down" size={18} color={colors.text} /></TouchableOpacity>
                      <Switch value={s.include} onValueChange={(on) => change(setInclude(plan, s.id, on))} accessibilityLabel={`Run step ${i + 1}`} testID={`agent-switch-${i}`} />
                    </>
                  )}
                </View>
                {!running && (s.status === 'waiting' || s.status === 'failed' || s.status === 'skipped')
                  ? <TextInput value={s.text} onChangeText={(t) => change(reword(plan, s.id, t))} multiline style={field} testID={`agent-text-${i}`} />
                  : <Text style={text}>{s.text}</Text>}
                {!!s.used?.length && s.used.map((u, k) => <Text key={k} style={meta}>Used: {u}</Text>)}
                {!!s.result && <Text style={text} testID={`agent-result-${i}`}>{s.result}</Text>}
                {!!s.error && <Text style={{ color: colors.error, ...TYPOGRAPHY.bodySmall }} testID={`agent-error-${i}`}>{s.error}</Text>}
              </Card>
            ))}
            {!running && !finished && (
              <View style={styles.row}>
                <TextInput value={extra} onChangeText={setExtra} placeholder="Add a step" placeholderTextColor={colors.textMuted} style={[...field, styles.grow]} testID="agent-add-text" />
                <Button title="Add" variant="outline" onPress={() => { change(addStep(plan, extra)); setExtra(''); }} testID="agent-add" />
              </View>
            )}
            {!!error && <Text style={{ color: colors.error, ...TYPOGRAPHY.bodySmall }}>{error}</Text>}
            {running
              ? <Button title="Stop after this step" variant="outline" onPress={() => { stop.current = true; }} testID="agent-stop" />
              : !finished && <Button title={plan.state === 'draft' ? `Run ${c!.total} step${c!.total === 1 ? '' : 's'}` : 'Resume'} onPress={run} disabled={c!.total === 0 || c!.done === c!.total} testID="agent-run" />}
            {running && <View style={styles.row}><ActivityIndicator color={colors.primary} /><Text style={meta}>Working...</Text></View>}
            {!running && <Button title="Back to my plans" variant="outline" onPress={() => { setPlan(null); setId(null); setGoal(''); }} testID="agent-back" />}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md },
  gap: { gap: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  grow: { flex: 1 },
  input: { borderWidth: 1, padding: SPACING.sm },
});

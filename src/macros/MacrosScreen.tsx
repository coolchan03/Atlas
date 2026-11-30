import React, { useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ScreenHeader } from '../components/ScreenHeader';
import { pcCall } from '../pc/client';
import { describeStep, moveStep, playMacro, WAIT, type Macro, type MacroStep } from './macros';
import { useMacros } from './store';

const fail = (title: string) => (e: unknown): void => Alert.alert(title, String((e as Error)?.message ?? e));
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const ADD: Array<{ id: string; label: string; make: (v: string) => MacroStep; hint: string }> = [
  { id: 'open', label: 'Open', hint: 'A file, folder or web address', make: (v) => ({ action: 'open.target', args: { target: v } }) },
  { id: 'type', label: 'Type', hint: 'Text to type', make: (v) => ({ action: 'keys.type', args: { text: v } }) },
  { id: 'keys', label: 'Press keys', hint: 'such as ctrl+s', make: (v) => ({ action: 'keys.press', args: { keys: v } }) },
  { id: 'wait', label: 'Wait', hint: 'seconds', make: (v) => ({ action: WAIT, args: { seconds: Number(v) } }) },
  { id: 'start', label: 'Start a program', hint: 'such as notepad', make: (v) => ({ action: 'apps.launch', args: { name: v } }) },
  { id: 'notify', label: 'Notify', hint: 'A message', make: (v) => ({ action: 'notify', args: { title: v } }) },
];

/** Steps to repeat on this PC: record what Atlas does, or build them by hand, then play them back. Windows asks about every step each time it runs. */
export const MacrosScreen: React.FC = () => {
  const { colors } = useTheme();
  const { macros, recording } = useMacros();
  const [name, setName] = useState('');
  const [adding, setAdding] = useState<string | null>(null);
  const [value, setValue] = useState('');
  const [draft, setDraft] = useState<MacroStep[]>([]);
  const [running, setRunning] = useState<{ id: string; step: number } | null>(null);
  const [report, setReport] = useState('');
  const stop = useRef(false);
  const meta = { color: colors.textMuted, ...TYPOGRAPHY.meta };
  const text = { color: colors.text, ...TYPOGRAPHY.body };

  const stopRecording = (): void => {
    const m = useMacros.getState().stopRecording(name || 'Recorded macro');
    setReport(m ? `Saved "${m.name}" with ${m.steps.length} step${m.steps.length === 1 ? '' : 's'}.` : 'Nothing that can be repeated was recorded.');
    setName('');
  };
  const addStep = (): void => {
    const kind = ADD.find((a) => a.id === adding);
    if (!kind || !value.trim()) return;
    setDraft([...draft, kind.make(value.trim())]); setValue(''); setAdding(null);
  };
  const saveDraft = (): void => { const r = useMacros.getState().add(name || 'My macro', draft); if ('error' in r) { fail('Cannot save')(r.error); return; } setDraft([]); setName(''); setReport(`Saved "${r.name}".`); };
  const play = (m: Macro): void => {
    stop.current = false; setReport(''); setRunning({ id: m.id, step: 0 });
    playMacro(m.steps, { call: pcCall, sleep, cancelled: () => stop.current, onStep: (i) => setRunning({ id: m.id, step: i }) })
      .then((r) => setReport(r.stoppedAt ? `Stopped at step ${r.stoppedAt.index + 1}: ${r.stoppedAt.error}` : `Done: ${r.done} steps.`))
      .catch(fail('The macro stopped')).finally(() => setRunning(null));
  };

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Macros" />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={meta}>A macro is a list of steps to repeat on this PC. Record what Atlas does (for you or the AI) or build one by hand. It does not watch your own mouse and keyboard. Windows shows each step and asks every time it runs, so nothing happens behind your back. Mouse clicks depend on where things are on the screen, so they can miss if windows move.</Text>
        <TextInput style={[styles.input, { color: colors.text, borderColor: colors.border }]} value={name} onChangeText={setName} placeholder="Name" placeholderTextColor={colors.textMuted} testID="macro-name" />
        {recording ? (
          <Card title="Recording" testID="macro-recording">
            <Text style={text} testID="macro-count">{recording.length} step{recording.length === 1 ? '' : 's'} so far</Text>
            {recording.map((s, i) => <Text key={`${i}-${s.action}`} style={meta}>{i + 1}. {describeStep(s)}</Text>)}
            <View style={styles.row}>
              <Button title="Stop and save" size="small" onPress={stopRecording} testID="macro-stop-record" />
              <Button title="Throw away" size="small" variant="ghost" onPress={() => useMacros.getState().cancelRecording()} testID="macro-cancel-record" />
            </View>
          </Card>
        ) : <Button title="Record what Atlas does" variant="outline" onPress={() => useMacros.getState().startRecording()} testID="macro-record" />}

        <Card title="Build one by hand">
          {draft.map((s, i) => (
            <View key={`${i}-${s.action}`} style={styles.row}>
              <Text style={[meta, styles.grow]}>{i + 1}. {describeStep(s)}</Text>
              <Button title="Up" size="small" variant="ghost" onPress={() => setDraft(moveStep(draft, i, -1))} testID={`draft-up-${i}`} />
              <Button title="Remove" size="small" variant="ghost" onPress={() => setDraft(draft.filter((_x, j) => j !== i))} testID={`draft-remove-${i}`} />
            </View>
          ))}
          <View style={styles.row}>{ADD.map((a) => <Button key={a.id} title={a.label} size="small" variant="outline" active={adding === a.id} onPress={() => setAdding(a.id)} testID={`macro-add-${a.id}`} />)}</View>
          {adding && (
            <>
              <TextInput style={[styles.input, { color: colors.text, borderColor: colors.border }]} value={value} onChangeText={setValue} placeholder={ADD.find((a) => a.id === adding)!.hint} placeholderTextColor={colors.textMuted} autoCapitalize="none" testID="macro-value" />
              <Button title="Add the step" size="small" onPress={addStep} testID="macro-add-step" />
            </>
          )}
          {draft.length > 0 && <Button title="Save this macro" onPress={saveDraft} testID="macro-save-draft" />}
        </Card>

        {macros.map((m) => (
          <Card key={m.id} title={m.name} testID={`macro-${m.id}`}>
            {m.steps.map((s, i) => <Text key={`${i}-${s.action}`} style={[meta, running?.id === m.id && running.step === i ? { color: colors.primary } : null]}>{i + 1}. {describeStep(s)}</Text>)}
            <View style={styles.row}>
              {running?.id === m.id
                ? <Button title="Stop" size="small" variant="outline" onPress={() => { stop.current = true; }} testID="macro-stop" />
                : <Button title="Play" size="small" disabled={!!running} onPress={() => play(m)} testID={`macro-play-${m.id}`} />}
              <Button title="Delete" size="small" variant="ghost" disabled={!!running} onPress={() => useMacros.getState().remove(m.id)} testID={`macro-delete-${m.id}`} />
            </View>
          </Card>
        ))}
        {!!report && <Text style={text} testID="macro-report">{report}</Text>}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, alignItems: 'center' },
  grow: { flex: 1 },
  input: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm, ...TYPOGRAPHY.body },
});

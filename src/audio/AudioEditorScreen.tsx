import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ScreenHeader } from '../components/ScreenHeader';
import { useRecordings } from '../atlasRecorder/store';
import { clock } from '../atlasRecorder/transcript';
import { askTarget, listen, load, render, saveCopy, searchFillers, stopListening, type FillerSearch, type Loaded } from './service';
import { FillerCard } from './FillerCard';
import { planSteps, type Step, type StepId } from './pipeline';
import { presetFor, PURPOSES, type Purpose, type TargetSpec } from './spec';
import type { Report } from './pipeline';
import type { Audio } from './wav';

const fail = (title: string) => (e: unknown): void => Alert.alert(title, String((e as Error)?.message ?? e));
const db = (x: number): string => `${x.toFixed(1)} dB`;
const lufs = (x: number | null): string => (x === null ? 'unknown' : `${x.toFixed(1)} LUFS`);
const length = (sec: number): string => clock(Math.round(sec));

function Compare({ report, seconds }: { report: Report; seconds: { before: number; after: number } }): React.ReactElement {
  const { colors } = useTheme();
  const rows: Array<[string, string, string]> = [
    ['Loudness', lufs(report.before.loudnessLufs), lufs(report.after.loudnessLufs)],
    ['Loudest peak', db(report.before.peakDb), db(report.after.peakDb)],
    ['Background noise', db(report.before.noiseFloorDb), db(report.after.noiseFloorDb)],
    ['Voice above the noise', db(report.before.snrDb), db(report.after.snrDb)],
    ['Longest pause', `${report.before.longestPauseSec.toFixed(1)} s`, `${report.after.longestPauseSec.toFixed(1)} s`],
    ['Length', length(seconds.before), length(seconds.after)],
  ];
  const meta = { color: colors.textMuted, ...TYPOGRAPHY.meta };
  return (
    <View testID="audio-compare">
      <View style={styles.line}><Text style={[meta, styles.wide]}> </Text><Text style={[meta, styles.col]}>Before</Text><Text style={[meta, styles.col]}>After</Text></View>
      {rows.map(([name, a, b]) => (
        <View key={name} style={styles.line}>
          <Text style={[{ color: colors.text, ...TYPOGRAPHY.bodySmall }, styles.wide]}>{name}</Text>
          <Text style={[{ color: colors.textMuted, ...TYPOGRAPHY.bodySmall }, styles.col]}>{a}</Text>
          <Text style={[{ color: colors.text, ...TYPOGRAPHY.bodySmall }, styles.col]}>{b}</Text>
        </View>
      ))}
    </View>
  );
}

/** Pick a recording, say what it is for, and the AI describes what a proper recording sounds like; Atlas then edits a copy to match. */
export const AudioEditorScreen: React.FC = () => {
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const startId = (useRoute<any>().params as { id?: string } | undefined)?.id;
  const recordings = useRecordings((s) => s.recordings).filter((r) => r.status !== 'processing');
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [purpose, setPurpose] = useState<Purpose>('podcast');
  const [spec, setSpec] = useState<TargetSpec>(presetFor('podcast'));
  const [description, setDescription] = useState('');
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');
  const [off, setOff] = useState<Set<StepId>>(new Set());
  const [cutFillers, setCutFillers] = useState(true);
  const [extras, setExtras] = useState({ phrases: false, repeats: true });
  const [search, setSearch] = useState<FillerSearch | null>(null);
  const [searching, setSearching] = useState<number | null>(null);
  const [work, setWork] = useState<{ label: string; fraction: number } | null>(null);
  const [result, setResult] = useState<{ audio: Audio; report: Report; cutSec: number } | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const stopRef = useRef(false);
  const text = { color: colors.text, ...TYPOGRAPHY.body };
  const meta = { color: colors.textMuted, ...TYPOGRAPHY.meta };

  const open = (id: string): void => {
    setNote('Reading the recording...');
    load(id).then((l) => { setLoaded(l); setNote(''); }).catch((e) => { setNote(''); fail('Cannot edit this recording')(e); });
  };
  useEffect(() => { if (startId) open(startId); return () => stopListening(); }, [startId]);

  const choosePurpose = (p: Purpose): void => { setPurpose(p); setSpec(presetFor(p)); setDescription(''); setResult(null); };
  const ask = (): void => {
    if (!loaded) return;
    setAsking(true);
    askTarget(purpose, loaded).then((r) => {
      setSpec(r.spec); setDescription(r.description);
      setNote(r.fromAi ? '' : `${r.error ? `The AI could not be reached (${r.error}). ` : 'The AI answer could not be read. '}A tested preset for this purpose is used instead.`);
    }).finally(() => setAsking(false));
  };

  const steps: Step[] = loaded ? planSteps(loaded.analysis, spec).map((s) => ({ ...s, on: s.on && !off.has(s.id) })) : [];
  const toggle = (id: StepId): void => setOff((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const findFillers = (): void => {
    if (!loaded) return;
    setSearching(0);
    searchFillers(loaded.id, { language: undefined, ...extras }, setSearching).then(setSearch).catch(fail('Could not find filler words')).finally(() => setSearching(null));
  };

  const run = (): void => {
    if (!loaded) return;
    stopRef.current = false;
    setResult(null); setSavedId(null); setWork({ label: 'Starting', fraction: 0 });
    const cut = cutFillers && search?.wordByWord && search.fillers.length ? { words: search.words, fillers: search.fillers } : undefined;
    render(loaded, { steps: steps.filter((s) => s.on).map((s) => s.id), spec, cut }, { progress: (label, fraction) => setWork({ label, fraction }), cancelled: () => stopRef.current })
      .then(setResult)
      .catch((e: Error) => { if (e.message !== 'cancelled') fail('The edit failed')(e); else setNote('Stopped. Nothing was saved.'); })
      .finally(() => setWork(null));
  };
  const save = (): void => { if (loaded && result) saveCopy(loaded, result.audio).then(setSavedId).catch(fail('Could not save')); };

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Audio editor" />
      <ScrollView contentContainerStyle={styles.body}>
        {!loaded && (
          <>
            <Text style={meta}>Choose a recording. Atlas measures it, asks the AI what a proper recording of this kind sounds like, and edits a copy to match. The original is never changed. Everything runs on this device.</Text>
            {recordings.length === 0 && <Card testID="audio-none"><Text style={text}>You have no recordings yet. Record or import one from the Recorder first.</Text></Card>}
            {recordings.map((r) => <Button key={r.id} title={`${r.title}  (${length(r.durationSec)})`} variant="outline" onPress={() => open(r.id)} testID={`audio-pick-${r.id}`} />)}
          </>
        )}
        {!!note && <Text style={meta} testID="audio-note">{note}</Text>}
        {loaded && (
          <>
            <Card title={loaded.title} testID="audio-findings">
              {loaded.findings.map((f) => <Text key={f} style={text}>{f}</Text>)}
              <View style={styles.row}>
                <Button title="Listen" size="small" variant="outline" onPress={() => { listen({ recordingId: loaded.id }).catch(fail('Cannot play')); }} testID="audio-listen-original" />
                <Button title="Stop" size="small" variant="ghost" onPress={stopListening} />
              </View>
            </Card>
            <Text style={text}>What is this recording for?</Text>
            <View style={styles.row}>{PURPOSES.map((p) => <Button key={p.id} title={p.label} size="small" variant="outline" active={purpose === p.id} onPress={() => choosePurpose(p.id)} testID={`audio-purpose-${p.id}`} />)}</View>
            <Text style={meta}>{PURPOSES.find((p) => p.id === purpose)!.hint}</Text>
            <Button title={asking ? 'Asking the AI...' : 'Ask the AI what it should sound like'} disabled={asking} onPress={ask} testID="audio-ask" />
            {!!description && <Card title="What the AI says a proper recording sounds like" testID="audio-description"><Text style={text}>{description}</Text><Text style={meta}>Target: {spec.loudnessLufs} LUFS, peaks under {spec.peakCeilingDb} dB.</Text></Card>}
            <FillerCard search={search} searching={searching} cut={cutFillers} extras={extras} on={{ find: findFillers, toggleCut: () => setCutFillers(!cutFillers), extras: setExtras }} />
            <Text style={text}>Steps</Text>
            {steps.map((s) => (
              <Card key={s.id} testID={`audio-step-${s.id}`}>
                <View style={styles.line}>
                  <Text style={[text, styles.wide]}>{s.label}</Text>
                  <Button title={s.on ? 'On' : 'Off'} size="small" variant="outline" active={s.on} onPress={() => toggle(s.id)} testID={`audio-toggle-${s.id}`} />
                </View>
                <Text style={meta}>{s.reason}</Text>
              </Card>
            ))}
            {work ? (
              <View style={styles.gap} testID="audio-working">
                <ActivityIndicator color={colors.primary} />
                <Text style={meta}>{work.label} ({Math.round(work.fraction * 100)}%). Long steps cannot be interrupted; Stop works between steps.</Text>
                <Button title="Stop" variant="outline" onPress={() => { stopRef.current = true; }} testID="audio-stop" />
              </View>
            ) : <Button title="Make the edited copy" onPress={run} testID="audio-run" />}
            {result && (
              <Card title="Result" testID="audio-result">
                <Compare report={result.report} seconds={{ before: loaded.audio.samples.length / loaded.audio.rate, after: result.audio.samples.length / result.audio.rate }} />
                {result.cutSec > 0 && <Text style={meta}>Filler words cut: {result.cutSec.toFixed(1)} s.</Text>}
                {result.report.notes.map((n) => <Text key={n} style={meta}>{n}</Text>)}
                <Text style={meta}>Voice focus and noise reduction are signal processing, not a separate voice recording. Listen before you keep it.</Text>
                <View style={styles.row}>
                  <Button title="Listen to the result" size="small" variant="outline" onPress={() => { listen({ audio: result.audio }).catch(fail('Cannot play')); }} testID="audio-listen-result" />
                  <Button title="Save as a new recording" size="small" onPress={save} disabled={!!savedId} testID="audio-save" />
                </View>
                {!!savedId && <Button title="Saved. Open it" size="small" variant="ghost" onPress={() => navigation.navigate('RecordingDetail', { id: savedId })} testID="audio-open-saved" />}
              </Card>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  gap: { gap: SPACING.sm },
  line: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingVertical: SPACING.xs },
  wide: { flex: 2 },
  col: { flex: 1, textAlign: 'right' },
});

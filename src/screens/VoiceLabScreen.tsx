import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Clipboard, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useWideLayout } from '../hooks/useWideLayout';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { ReadVoiceChooser } from '../atlasVoice/ReadVoiceChooser';
import {
  DEFAULT_LAB_TEXT, LAB_SAMPLES, LAB_STEPS, LabReport, findings, formatReport, labAvailable, playThroughVoice, playWithAndroid, recommendSteps, runVoiceLab, stopLab,
} from '../atlasVoice/voiceLab';
import { readVoiceProfile } from '../atlasVoice/readAloud';
import { useVoiceProfiles } from '../atlasVoice/profiles';
import { ErrorState } from '../components/ErrorState';
import { ActionGateNotice, useActionGate } from '../components/ActionGate';
import { currentTarget } from '../platform/featureSupport';
import { useScreenGuard } from '../platform/actionReadiness';

/** Hidden screen (tap the version in About seven times): a deeper test of the cloning voice. */
export const VoiceLabScreen: React.FC = () => {
  const wide = useWideLayout();
  const { colors } = useTheme();
  const target = currentTarget();
  const [text, setText] = useState(DEFAULT_LAB_TEXT);
  const [steps, setSteps] = useState<number[]>(LAB_STEPS);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ report: LabReport; voice: string; text: string } | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const profiles = useVoiceProfiles((st) => st.profiles);
  const setProfileSteps = useVoiceProfiles((st) => st.setSteps);
  const current = readVoiceProfile();
  const own = profiles.find((p) => p.id === current?.id)?.steps;

  const toggle = (n: number) => setSteps((s) => (s.includes(n) ? s.filter((x) => x !== n) : [...s, n].sort((a, b) => a - b)));
  const run = useCallback(async () => {
    setBusy(true); setError(''); setCopied(false);
    try {
      const out = await runVoiceLab(text.trim() || DEFAULT_LAB_TEXT, steps);
      setResult({ ...out, text: text.trim() || DEFAULT_LAB_TEXT });
    } catch (e) { setError((e as Error)?.message || 'The lab failed'); }
    finally { setBusy(false); }
  }, [text, steps]);
  const play = (fn: (p: string) => Promise<boolean>, path: string) => { fn(path).catch((e: Error) => setError(e?.message || 'Could not play it')); };
  const runDisabled = busy || !steps.length || !labAvailable();
  const small = [styles.small, { color: colors.textSecondary }];
  const screenGuard = useScreenGuard('VoiceLab', target);
  const runGate = useActionGate({ screen: 'VoiceLab', action: 'run-voice-lab', onPress: run, disabled: runDisabled });

  if (screenGuard.checked && !screenGuard.allowed) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={['top']} testID="voice-lab-screen">
        <ScreenHeader title="Voice lab" />
        <View style={styles.body}>
          <ActionGateNotice message={screenGuard.notice || screenGuard.reason} testID="voice-lab-screen-blocked" />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Voice lab" />
      <ScrollView contentContainerStyle={[styles.body, wide.column]} keyboardShouldPersistTaps="handled">
        <Text style={small}>
          Makes the same sentence with the cloned voice at several quality steps, saves each as a WAV file, and measures it. Play each file two ways: if it sounds
          clean with Android's player but glitches through the voice output, the problem is playback; if it glitches both ways, it is the voice.
        </Text>
        <Text style={[styles.label, { color: colors.text }]}>Voice (must have a recording)</Text>
        <ReadVoiceChooser />
        <Text style={[styles.label, { color: colors.text }]}>Sentence</Text>
        <TextInput accessibilityLabel="Sentence to read aloud" testID="voice-lab-text" value={text} onChangeText={setText} multiline
          style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]} />
        <View style={styles.row}>
          {LAB_SAMPLES.map((x) => (
            <TouchableOpacity key={x.label} onPress={() => setText(x.text)} accessibilityRole="button" accessibilityLabel={`Use sample: ${x.label}`} accessibilityState={{ selected: text === x.text }} testID={`voice-lab-sample-${x.label}`}
              style={[styles.chip, { borderColor: text === x.text ? colors.primary : colors.border, backgroundColor: colors.surface }]}>
              <Text style={{ color: colors.text }}>{x.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <Text style={[styles.label, { color: colors.text }]}>Quality steps to compare</Text>
        <View style={styles.row}>
          {LAB_STEPS.concat([8]).map((n) => (
            <TouchableOpacity key={n} onPress={() => toggle(n)} accessibilityRole="checkbox" accessibilityLabel={`${n} quality steps`} accessibilityState={{ checked: steps.includes(n) }} testID={`voice-lab-step-${n}`}
              style={[styles.chip, { borderColor: steps.includes(n) ? colors.primary : colors.border, backgroundColor: steps.includes(n) ? colors.primary : colors.surface }]}>
              <Text style={{ color: steps.includes(n) ? colors.background : colors.text }}>{n}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <TouchableOpacity onPress={runGate.onPress} disabled={runDisabled} testID="voice-lab-run" accessibilityRole="button" accessibilityLabel="Run the voice test"
          accessibilityState={{ disabled: runDisabled, busy }} style={[styles.action, { borderColor: colors.primary }, runDisabled && styles.dim]}>
          {busy ? <ActivityIndicator color={colors.primary} /> : <Text style={{ color: colors.primary }}>Run the test</Text>}
        </TouchableOpacity>
        <ActionGateNotice message={runGate.notice} testID="voice-lab-run-gate" />
        {!labAvailable() && (
          <ErrorState
            message="The lab needs the cloning voice, which this version of the app does not include."
            testID="voice-lab-unavailable"
          />
        )}
        {!!error && <ErrorState message={String(error)} testID="voice-lab-error" />}

        {result && (
          <View style={styles.results} testID="voice-lab-results">
            {result.report.runs.map((r) => (
              <View key={r.label} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} testID={`voice-lab-run-${r.steps}`}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>{r.label}</Text>
                {r.stats ? (
                  <>
                    <Text style={small}>
                      {r.millis} ms to make {r.stats.seconds.toFixed(2)} s · {r.audioRate} Hz (engine {r.engineRate}) · {r.stats.bursts} bursts · gap {r.stats.longestGapMs} ms · lead {r.stats.leadSilenceMs} ms · trail {r.stats.trailSilenceMs} ms · clipped {r.stats.clippedPercent.toFixed(1)}%
                    </Text>
                    <View style={styles.row}>
                      <TouchableOpacity onPress={() => play(playThroughVoice, r.path)} style={[styles.action, { borderColor: colors.primary }]} testID={`voice-lab-play-voice-${r.steps}`} accessibilityRole="button" accessibilityLabel="Play through the voice">
                        <Text style={{ color: colors.primary }}>Play through the voice</Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => play(playWithAndroid, r.path)} style={[styles.action, { borderColor: colors.primary }]} testID={`voice-lab-play-android-${r.steps}`} accessibilityRole="button" accessibilityLabel="Play with Android">
                        <Text style={{ color: colors.primary }}>Play with Android</Text>
                      </TouchableOpacity>
                    </View>
                  </>
                ) : <Text style={[styles.small, { color: colors.error }]}>Failed: {r.error}</Text>}
              </View>
            ))}
            <Text style={[styles.label, { color: colors.text }]}>What the numbers suggest</Text>
            {findings(result.report, result.text).map((x) => <Text key={x} style={small}>{'•'} {x}</Text>)}
            {(() => {
              const advice = recommendSteps(result.report, result.text);
              return (
                <View style={styles.results} testID="voice-lab-advice">
                  <Text style={[styles.label, { color: colors.text }]}>Quality for this voice</Text>
                  <Text style={small}>{advice ? advice.why : 'No setting came out clean enough to recommend one.'}{own ? ` This voice is set to ${own} steps.` : ' This voice follows the app setting (automatic by default).'}</Text>
                  <View style={styles.row}>
                    {!!advice && !!current && (
                      <TouchableOpacity onPress={() => setProfileSteps(current.id, advice.steps)} style={[styles.action, { borderColor: colors.primary }]} testID="voice-lab-use-steps" accessibilityRole="button" accessibilityLabel={`Use ${advice.steps} steps for ${result.voice}`}>
                        <Text style={{ color: colors.primary }}>Use {advice.steps} steps for {result.voice}</Text>
                      </TouchableOpacity>
                    )}
                    {!!own && !!current && (
                      <TouchableOpacity onPress={() => setProfileSteps(current.id, undefined)} style={[styles.action, { borderColor: colors.border }]} testID="voice-lab-clear-steps" accessibilityRole="button" accessibilityLabel="Follow the app setting">
                        <Text style={{ color: colors.text }}>Follow the app setting</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              );
            })()}
            <Text style={small}>Files are in {result.report.folder}</Text>
            <View style={styles.row}>
              <TouchableOpacity onPress={() => { Clipboard.setString(formatReport(result.report, result.text, result.voice)); setCopied(true); }} style={[styles.action, { borderColor: colors.border }]} testID="voice-lab-copy" accessibilityRole="button" accessibilityLabel="Copy report">
                <Text style={{ color: colors.text }}>{copied ? 'Copied' : 'Copy report'}</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => { stopLab().catch(() => undefined); }} style={[styles.action, { borderColor: colors.border }]} testID="voice-lab-stop" accessibilityRole="button" accessibilityLabel="Stop playing">
                <Text style={{ color: colors.text }}>Stop playing</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { padding: SPACING.lg, paddingBottom: SPACING.xxl, gap: SPACING.md },
  label: { ...TYPOGRAPHY.h3 },
  small: { ...TYPOGRAPHY.bodySmall },
  input: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, minHeight: 64 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  chip: { borderWidth: 1, borderRadius: 16, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, justifyContent: 'center', minHeight: 48 },
  action: { borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, alignItems: 'center', justifyContent: 'center', minHeight: 48 },
  dim: { opacity: 0.5 },
  results: { gap: SPACING.sm },
  card: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, gap: SPACING.sm },
  cardTitle: { ...TYPOGRAPHY.h3 },
});

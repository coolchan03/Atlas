import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { FONT_SIZE } from '../constants';
import {
  NPU_TTS_MODELS,
  NPU_VOICE_TEST_TEXT,
  deleteNpuVoice,
  downloadNpuVoice,
  isNpuVoicePlatform,
  npuVoiceSizeLabel,
  playNpuAudio,
  refreshInstalledNpuVoices,
  stopNpuAudio,
  synthesizeNpuVoice,
  useNpuVoiceState,
} from './npuTts';
import { whatToTry } from '../utils/whatToTry';

/** Experimental NPU voice: download one llama.rn TTS model, make a test phrase, play it. */
export function NpuVoiceCard() {
  const { colors } = useTheme();
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState('');
  const installed = useNpuVoiceState((s) => s.installed);
  const progress = useNpuVoiceState((s) => s.progress);
  const synthesizing = useNpuVoiceState((s) => s.synthesizing);
  const status = useNpuVoiceState((s) => s.status);
  const error = useNpuVoiceState((s) => s.error);

  useEffect(() => {
    if (!isNpuVoicePlatform()) return;
    refreshInstalledNpuVoices().catch(() => undefined);
    return () => stopNpuAudio();
  }, []);

  if (!isNpuVoicePlatform()) return null;

  const download = async (id: string) => {
    setBusy(`download:${  id}`);
    setResult('');
    try {
      await downloadNpuVoice(id);
    } catch (e: any) {
      setResult(whatToTry(e));
    } finally {
      setBusy(null);
    }
  };

  const remove = async (id: string) => {
    setBusy(`delete:${  id}`);
    setResult('');
    try {
      await deleteNpuVoice(id);
    } catch (e: any) {
      setResult(whatToTry(e));
    } finally {
      setBusy(null);
    }
  };

  const speak = async (id: string) => {
    setResult('');
    try {
      const made = await synthesizeNpuVoice(id, NPU_VOICE_TEST_TEXT);
      setResult(`Made ${  made.seconds.toFixed(1)  } s of speech on the ${  made.usedNpu ? 'NPU' : 'CPU'  }.`);
      await playNpuAudio(made.path);
    } catch (e: any) {
      setResult(whatToTry(e));
    }
  };

  return (
    <View style={[styles.card, { backgroundColor: colors.surface }]} testID="npu-voice-card">
      <Text style={[styles.title, { color: colors.text }]}>Natural voice on the NPU (experimental)</Text>
      <Text style={[styles.body, { color: colors.textSecondary }]}>
        Runs a neural voice model with llama.rn. On a Snapdragon phone it tries the Hexagon NPU first and uses the CPU
        only if the NPU cannot load it. Download once, then test a phrase. This does not replace the reading voice yet.
      </Text>
      {NPU_TTS_MODELS.map((model) => {
        const have = installed[model.id] === true;
        const p = progress[model.id];
        const rowBusy = busy === `download:${model.id}` || busy === `delete:${model.id}`;
        return (
          <View key={model.id} style={[styles.row, { borderColor: have ? colors.primary : colors.border }]}>
            <Text style={[styles.name, { color: colors.text }]}>{model.name}</Text>
            <Text style={[styles.meta, { color: colors.textMuted }]}>
              {model.desc} {npuVoiceSizeLabel(model)}{have ? ' · on phone' : ''}
            </Text>
            <View style={styles.actions}>
              {p !== undefined ? (
                <View style={styles.progressRow} testID={`npu-voice-progress-${model.id}`}>
                  <ActivityIndicator color={colors.primary} />
                  <Text style={[styles.meta, { color: colors.primary }]}>{Math.round(p * 100)}%</Text>
                </View>
              ) : have ? (
                <>
                  <TouchableOpacity
                    testID={`npu-voice-test-${model.id}`}
                    disabled={synthesizing}
                    onPress={() => speak(model.id)}
                    style={[styles.pill, { backgroundColor: colors.primary }, synthesizing && styles.dimmed]}
                  >
                    <Text style={[styles.actionText, { color: colors.background }]}>
                      {synthesizing ? 'Working…' : 'Test voice'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID={`npu-voice-stop-${model.id}`}
                    onPress={stopNpuAudio}
                    style={[styles.pill, { backgroundColor: colors.background }]}
                  >
                    <Text style={[styles.actionText, { color: colors.text }]}>Stop</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID={`npu-voice-delete-${model.id}`}
                    disabled={rowBusy || synthesizing}
                    onPress={() => remove(model.id)}
                  >
                    <Text style={[styles.meta, { color: colors.textMuted }]}>Delete</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <TouchableOpacity
                  testID={`npu-voice-download-${model.id}`}
                  disabled={rowBusy}
                  onPress={() => download(model.id)}
                  style={[styles.pill, { backgroundColor: colors.primary }, rowBusy && styles.dimmed]}
                >
                  <Text style={[styles.actionText, { color: colors.background }]}>
                    {rowBusy ? 'Preparing…' : 'Download'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        );
      })}
      {status ? (
        <Text style={[styles.body, { color: colors.textSecondary }]} testID="npu-voice-status">{status}</Text>
      ) : null}
      {error ? <Text style={[styles.body, { color: colors.error }]}>{error}</Text> : null}
      {result ? (
        <Text style={[styles.body, { color: colors.textSecondary }]} testID="npu-voice-result">{result}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 10, padding: 14, marginBottom: 12 },
  title: { fontSize: FONT_SIZE.bodyLarge, fontWeight: '400', marginBottom: 6 },
  body: { fontSize: FONT_SIZE.compact, lineHeight: 18 },
  row: { borderWidth: 1, borderRadius: 10, padding: 12, marginTop: 10 },
  name: { fontWeight: '400' },
  meta: { fontSize: FONT_SIZE.small, lineHeight: 16, marginTop: 2 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10, flexWrap: 'wrap' },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16 },
  actionText: { fontSize: FONT_SIZE.compact, fontWeight: '400' },
  dimmed: { opacity: 0.5 },
});

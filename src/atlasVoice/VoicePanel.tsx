import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { useAtlasVoiceStore } from './store';
import { speak } from './tts';
import { VoiceProfilesCard } from './VoiceProfilesCard';
import { NpuVoiceCard } from './NpuVoiceCard';
import { VoiceCloneCard } from './VoiceCloneCard';
import { voiceCatalog, useNeuralVoices, refreshInstalled, downloadVoice, cancelVoiceDownload, deleteVoice, selectVoice, neuralAvailable } from './neural';
import { whatToTry } from '../utils/whatToTry';
import { FONT_SIZE } from '../constants';

const RATES = [0.75, 1, 1.25, 1.5];

/** Models -> Voice: settings for the phone's built-in voice (replaces the paid voice-models tab). */
export function AtlasVoicePanel() {
  const { colors } = useTheme();
  const rate = useAtlasVoiceStore((s) => s.rate);
  const setRate = useAtlasVoiceStore((s) => s.setRate);
  const autoSpeak = useAtlasVoiceStore((s) => s.autoSpeakInChat);
  const setAutoSpeak = useAtlasVoiceStore((s) => s.setAutoSpeakInChat);
  const openTtsSettings = () => {
    Linking.sendIntent('com.android.settings.TTS_SETTINGS').catch(() => Linking.openSettings());
  };
  const card = [styles.card, { backgroundColor: colors.surface }];
  const current = useAtlasVoiceStore((s) => s.neuralVoice);
  const sid = useAtlasVoiceStore((s) => s.neuralSid);
  const progress = useNeuralVoices((s) => s.progress);
  const installed = useNeuralVoices((s) => s.installed);
  const speakerCount = useNeuralVoices((s) => s.speakerCount);
  const [loading, setLoading] = useState<string | null>(null);
  useEffect(() => { refreshInstalled().catch(() => undefined); }, []);
  const choose = async (id: string, speaker?: number) => {
    setLoading(id || 'phone');
    try {
      await selectVoice(id, speaker);
      speak(id ? 'Hi. This is how I will sound from now on.' : 'This is the phone voice.', 'voice-test');
    } catch (e: any) { Alert.alert('Could not use this voice', whatToTry(e)); } finally { setLoading(null); }
  };
  const get = async (id: string) => {
    try { await downloadVoice(id); await choose(id, 0); }
    catch (e: any) { if (!/cancel/i.test(String(e?.message))) Alert.alert('Download failed', `${whatToTry(e)}\n\nYou need internet for the download. After that the voice works offline.`); }
  };
  const mb = (b: number) => `${Math.round(b / 1e6)} MB`;
  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      {neuralAvailable() && (
        <View style={card}>
          <Text style={[styles.h, { color: colors.text }]}>Natural voices (recommended)</Text>
          <Text style={[styles.p, { color: colors.textSecondary }]}>
            Human-sounding voices that run on this device with no internet. Download once (Wi-Fi recommended), then tap to use.
            Other languages (phrase cards) still use the phone voice. To add a voice you downloaded yourself (a sherpa-onnx .tar.bz2 such as Piper or Kokoro), use Import Local File on the Models tab.
          </Text>
          <TouchableOpacity onPress={() => choose('')} style={[styles.voiceRow, { borderColor: !current ? colors.primary : colors.border }]}>
            <View style={styles.flex}>
              <Text style={[styles.name, { color: colors.text }]}>Phone voice</Text>
              <Text style={[styles.meta, { color: colors.textMuted }]}>Built in, uses least battery</Text>
            </View>
            {loading === 'phone' ? <ActivityIndicator color={colors.primary} /> : !current ? <Text style={{ color: colors.primary }}>In use</Text> : null}
          </TouchableOpacity>
          {voiceCatalog(installed).map((v) => {
            const have = installed[v.id] !== undefined;
            const p = progress[v.id];
            const inUse = current === v.id;
            return (
              <View key={v.id} style={[styles.voiceRow, styles.voiceColumn, { borderColor: inUse ? colors.primary : colors.border }]}>
                <View style={styles.rowBetween}>
                  <TouchableOpacity style={styles.flex} disabled={!have} onPress={() => choose(v.id, inUse ? sid : 0)}>
                    <Text style={[styles.name, { color: colors.text }]}>{v.name}</Text>
                    <Text style={[styles.meta, { color: colors.textMuted }]}>{v.desc} {have ? `(${mb(installed[v.id])} on phone)` : v.size}</Text>
                  </TouchableOpacity>
                  {loading === v.id ? <ActivityIndicator color={colors.primary} />
                    : p !== undefined ? (
                      <TouchableOpacity onPress={() => cancelVoiceDownload(v.id)} accessibilityLabel={`Cancel download of ${v.name}`} style={styles.actions}>
                        <Text style={{ color: colors.primary }}>{p >= 0 ? `${Math.round(p * 100)}%` : '...'}</Text>
                        <Icon name="x" size={14} color={colors.primary} />
                      </TouchableOpacity>
                    ) : have ? (
                      <View style={styles.actions}>
                        {inUse ? <Text style={{ color: colors.primary }}>In use</Text> : <TouchableOpacity onPress={() => choose(v.id, 0)}><Text style={{ color: colors.primary }}>Use</Text></TouchableOpacity>}
                        <TouchableOpacity onPress={() => Alert.alert('Delete voice?', v.name, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => { deleteVoice(v.id).catch((e) => Alert.alert('Could not delete', whatToTry(e))); } }])}>
                          <Text style={{ color: colors.textMuted }}>Delete</Text>
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <TouchableOpacity onPress={() => get(v.id)}><Text style={[styles.name, { color: colors.primary }]}>Download</Text></TouchableOpacity>
                    )}
                </View>
                {inUse && v.imported && (speakerCount[v.id] ?? 0) > 1 && (
                  <View style={[styles.row, styles.stepper]} testID="imported-speaker-stepper">
                    <TouchableOpacity disabled={sid <= 0} onPress={() => choose(v.id, sid - 1)} style={[styles.pill, { backgroundColor: colors.background }]} accessibilityLabel="Previous speaker">
                      <Text style={{ color: colors.text }}>-</Text>
                    </TouchableOpacity>
                    <Text style={[styles.p, styles.stepperText, { color: colors.text }]}>Speaker {sid + 1} of {speakerCount[v.id]}</Text>
                    <TouchableOpacity disabled={sid >= speakerCount[v.id] - 1} onPress={() => choose(v.id, sid + 1)} style={[styles.pill, { backgroundColor: colors.background }]} accessibilityLabel="Next speaker">
                      <Text style={{ color: colors.text }}>+</Text>
                    </TouchableOpacity>
                  </View>
                )}
                {inUse && v.speakers && (
                  <View style={[styles.row, styles.speakers]}>
                    {v.speakers.map((k) => (
                      <TouchableOpacity key={k.sid} onPress={() => choose(v.id, k.sid)} style={[styles.pill, { backgroundColor: sid === k.sid ? colors.primary : colors.background }]}>
                        <Text style={[styles.speaker, { color: sid === k.sid ? colors.background : colors.text }]}>{k.name} · {k.accent}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
              </View>
            );
          })}
        </View>
      )}
      <VoiceCloneCard />
      <VoiceProfilesCard />
      <View style={card}>
        <Text style={[styles.h, { color: colors.text }]}>Phone voice settings</Text>
        <Text style={[styles.p, { color: colors.textSecondary }]}>
          The phone voice is used when no natural voice is chosen, and for other languages. For offline use, open the
          phone's text-to-speech settings and install the voice data for your languages.
        </Text>
        <TouchableOpacity style={[styles.btn, { borderColor: colors.primary }]} onPress={openTtsSettings}>
          <Text style={{ color: colors.primary }}>Open phone voice settings</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.btn, { borderColor: colors.primary }]}
          onPress={() => speak('This is how answers will sound. If you can hear this, voice is working.', 'voice-test')}
        >
          <Text style={{ color: colors.primary }}>Test voice</Text>
        </TouchableOpacity>
      </View>
      <NpuVoiceCard />
      <View style={card}>
        <Text style={[styles.h, { color: colors.text }]}>Speed</Text>
        <View style={styles.row}>
          {RATES.map((r) => (
            <TouchableOpacity
              key={r}
              onPress={() => setRate(r)}
              style={[styles.pill, { backgroundColor: r === rate ? colors.primary : colors.background }]}
            >
              <Text style={{ color: r === rate ? colors.background : colors.text }}>{r}x</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
      <View style={[card, styles.rowBetween]}>
        <View style={styles.flex}>
          <Text style={[styles.h, { color: colors.text }]}>Read answers aloud in text chats</Text>
          <Text style={[styles.p, { color: colors.textSecondary }]}>Voice mode always reads answers aloud.</Text>
        </View>
        <Switch accessibilityLabel="Read answers aloud in text chats" value={autoSpeak} onValueChange={setAutoSpeak} />
      </View>
      <View style={card}>
        <Text style={[styles.h, { color: colors.text }]}>Talking to the app</Text>
        <Text style={[styles.p, { color: colors.textSecondary }]}>
          To talk instead of type, download a speech-to-text (Whisper) model in the Transcription tab. Without one,
          Atlas uses your phone's own speech recognition (for example Google speech, used by Gboard voice typing),
          asking it to stay offline; download its offline language in the phone's settings so nothing is sent online.
          Then tap the phone icon at the top of a chat. Turn on Hands-free for a back-and-forth conversation like a phone call.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 16, paddingBottom: 120 },
  card: { borderRadius: 10, padding: 14, marginBottom: 12 },
  h: { fontSize: FONT_SIZE.bodyLarge, fontWeight: '400', marginBottom: 6 },
  p: { fontSize: FONT_SIZE.compact, lineHeight: 18 },
  btn: { borderWidth: 1, borderRadius: 8, paddingVertical: 10, alignItems: 'center', marginTop: 10 },
  row: { flexDirection: 'row', gap: 8 },
  pill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16 },
  rowBetween: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1, paddingRight: 10 },
  name: { fontWeight: '400' },
  meta: { fontSize: FONT_SIZE.small },
  voiceColumn: { flexDirection: 'column', alignItems: 'stretch' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  speakers: { flexWrap: 'wrap', marginTop: 10 },
  speaker: { fontSize: FONT_SIZE.compact },
  stepper: { alignItems: 'center', marginTop: 10 },
  stepperText: { minWidth: 120, textAlign: 'center' },
  voiceRow: { borderWidth: 1, borderRadius: 10, padding: 12, marginTop: 10, flexDirection: 'row', alignItems: 'center' },
});

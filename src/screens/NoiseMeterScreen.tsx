import { logIgnored } from '../utils/logIgnored';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Platform,
  PermissionsAndroid,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { AudioRecorder } from 'react-native-audio-api';
import { useTheme } from '../theme';
import { useEmergencyColors, useOffGrid } from '../atlasTools/offGrid';
import { audioSessionManager } from '../services/audioSessionManager';
import { ScreenBackground } from '../components/ScreenBackground';
import { ScreenHeader } from '../components/ScreenHeader';
import { TYPOGRAPHY, SPACING , FONT_SIZE } from '../constants';
import { HUE, NIGHT, ON_COLOR } from '../design/hues';

const DB_MIN = 0;
const DB_MAX = 120;
const SPL_OFFSET = 90;

function dbLabel(db: number): string {
  if (db < 40) return 'Quiet';
  if (db < 60) return 'Moderate';
  if (db < 80) return 'Loud';
  if (db < 100) return 'Very loud';
  return 'Dangerous';
}

/** Text and icon color on the accent-filled Start button. */
const ON_ACCENT = ON_COLOR;

const uiStyles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flex: 1, alignItems: 'center', paddingVertical: SPACING.xl, paddingHorizontal: SPACING.lg },
  barBox: { width: 32, height: 240, borderRadius: 6, overflow: 'hidden', marginBottom: 20 },
  barFill: { position: 'absolute', bottom: 0, left: 0, right: 0 },
  reading: { fontSize: FONT_SIZE.display4xl },
  subReading: { marginTop: SPACING.xs },
  toggleButton: { marginTop: SPACING.xl, paddingHorizontal: SPACING.xl, paddingVertical: 14, borderRadius: 10, alignItems: 'center' },
  toggleText: { fontSize: FONT_SIZE.subtitle },
  hint: { marginTop: SPACING.sm, fontSize: FONT_SIZE.small, textAlign: 'center' },
  statsRow: { flexDirection: 'row', marginTop: SPACING.xl, gap: SPACING.xxl },
  statItem: { alignItems: 'center' },
  statLabel: { fontSize: FONT_SIZE.caption, marginTop: 2 },
  outlined: { borderWidth: 1 },
});

export const NoiseMeterScreen: React.FC = () => {
  const { colors: base } = useTheme();
  const colors = useEmergencyColors(base);
  const night = useOffGrid((s) => s.nightRed);
  const [running, setRunning] = useState(false);
  const [db, setDb] = useState<number | null>(null);
  const barAnim = useRef(new Animated.Value(0)).current;
  const recorderRef = useRef<AudioRecorder | null>(null);
  const accent = night ? NIGHT.accent : HUE.green600;

  const barColor = db === null ? colors.border
    : db >= 100 ? HUE.red600
    : db >= 80 ? HUE.amber600
    : accent;

  useEffect(() => {
    return () => { stopMeter(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const stopMeter = useCallback(() => {
    try { recorderRef.current?.stop(); } catch (skippedError) { /* ignore */ logIgnored('NoiseMeterScreen.tsx line 74')(skippedError); }
    recorderRef.current = null;
    audioSessionManager.restorePlaybackAfterRecording().catch(logIgnored('audioSessionManager.restorePlaybackAfterRecording()'));
  }, []);

  const startMeter = useCallback(async (): Promise<boolean> => {
    if (Platform.OS === 'android') {
      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
        { title: 'Microphone', message: 'The noise meter needs the microphone.', buttonPositive: 'Allow' },
      );
      if (granted !== PermissionsAndroid.RESULTS.GRANTED) return false;
    }
    await audioSessionManager.ensureRecording();
    const rec = new AudioRecorder();
    recorderRef.current = rec;
    (rec as any).onAudioReady(
      { sampleRate: 16000, bufferLength: 1600, channelCount: 1 },
      (event: any) => {
        const data: Float32Array = event.buffer.getChannelData(0);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
        const rms = Math.sqrt(sum / Math.max(1, data.length));
        const dbfs = 20 * Math.log10(Math.max(rms, 1e-9));
        const spl = Math.max(0, Math.min(DB_MAX, dbfs + SPL_OFFSET));
        setDb(Math.round(spl));
        const fraction = (spl - DB_MIN) / (DB_MAX - DB_MIN);
        Animated.timing(barAnim, { toValue: fraction, duration: 80, useNativeDriver: false }).start();
      },
    );
    try { (rec as any).start(); } catch { stopMeter(); return false; }
    return true;
  }, [barAnim, stopMeter]);

  const toggle = useCallback(async () => {
    if (running) {
      stopMeter();
      setRunning(false);
      setDb(null);
      barAnim.setValue(0);
    } else {
      const ok = await startMeter();
      if (ok) setRunning(true);
    }
  }, [running, startMeter, stopMeter, barAnim]);

  const barHeight = barAnim.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] });

  return (
    <SafeAreaView style={[uiStyles.screen, { backgroundColor: colors.background }]}>
      <ScreenBackground screenKey="NoiseMeter" />
      <ScreenHeader title="Noise Meter" colors={colors} />
      <ScrollView contentContainerStyle={uiStyles.content}>
        <View style={[uiStyles.barBox, uiStyles.outlined, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Animated.View style={[uiStyles.barFill, { height: barHeight, backgroundColor: barColor }]} />
        </View>
        <Text style={[{ color: colors.text, ...TYPOGRAPHY.body }, uiStyles.reading]}>
          {db !== null ? `${db}` : '--'}
        </Text>
        <Text style={[{ color: colors.textSecondary, ...TYPOGRAPHY.bodySmall }, uiStyles.subReading]}>
          {db !== null ? `dB SPL - ${dbLabel(db)}` : 'dB SPL'}
        </Text>
        <TouchableOpacity
          onPress={toggle}
          style={[uiStyles.toggleButton, running && uiStyles.outlined, { backgroundColor: running ? colors.surface : accent, borderColor: colors.border }]}>
          <Icon name={running ? 'square' : 'mic'} size={20} color={running ? colors.text : ON_ACCENT} />
          <Text style={[{ color: running ? colors.text : ON_ACCENT, marginTop: SPACING.xs }, uiStyles.toggleText]}>
            {running ? 'Stop' : 'Start'}
          </Text>
        </TouchableOpacity>
        <Text style={[{ color: colors.textMuted }, uiStyles.hint]}>
          Readings are approximate. Phone microphones vary by device.
        </Text>
        <View style={uiStyles.statsRow}>
          {[
            { label: 'Quiet', value: '< 40 dB' },
            { label: 'Moderate', value: '40-60 dB' },
            { label: 'Loud', value: '60-80 dB' },
            { label: 'Dangerous', value: '> 100 dB' },
          ].map((r) => (
            <View key={r.label} style={uiStyles.statItem}>
              <Text style={{ color: colors.text, ...TYPOGRAPHY.bodySmall }}>{r.label}</Text>
              <Text style={[{ color: colors.textSecondary }, uiStyles.statLabel]}>{r.value}</Text>
            </View>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

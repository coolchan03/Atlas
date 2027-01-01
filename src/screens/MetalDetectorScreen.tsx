import { logIgnored } from '../utils/logIgnored';
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  NativeEventEmitter,
  NativeModules,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useWideLayout } from '../hooks/useWideLayout';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { useEmergencyColors, useOffGrid } from '../atlasTools/offGrid';
import { ScreenBackground } from '../components/ScreenBackground';
import { ScreenHeader } from '../components/ScreenHeader';
import { TYPOGRAPHY, SPACING , FONT_SIZE } from '../constants';
import { useMotionReduced } from '../design/motion';
import { HUE, NIGHT } from '../design/hues';

const Native: any = NativeModules.AtlasSensor;

function alertLabel(mag: number, baseline: number | null): { text: string; color: string } {
  const delta = baseline !== null ? mag - baseline : mag;
  const val = baseline !== null ? Math.abs(delta) : mag;
  if (val > 100) return { text: 'Metal detected', color: HUE.red600 };
  if (val > 70) return { text: 'Elevated', color: HUE.amber600 };
  return { text: 'Normal', color: HUE.green600 };
}

const uiStyles = StyleSheet.create({
  flexOne: { flex: 1 },
  content: { flex: 1, alignItems: 'center', paddingVertical: SPACING.xl, paddingHorizontal: SPACING.lg },
  meterBar: { width: '80%', height: 20, borderRadius: 10, overflow: 'hidden', marginBottom: SPACING.xl },
  meterFill: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  meterValue: { fontSize: FONT_SIZE.display4xl },
  topTight: { marginTop: SPACING.xs },
  meterLabel: { marginTop: SPACING.sm, fontSize: FONT_SIZE.heading },
  actionRow: { marginTop: 20, flexDirection: 'row', gap: SPACING.md },
  button: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 10, alignItems: 'center', borderWidth: 1 },
  buttonText: { fontSize: FONT_SIZE.body },
  infoCard: { marginTop: SPACING.xl, padding: SPACING.lg, borderRadius: 10, borderWidth: 1, width: '100%' },
  infoTitle: { fontSize: FONT_SIZE.caption, marginBottom: 6 },
  spreadRow: { flexDirection: 'row', justifyContent: 'space-between' },
  small: { fontSize: FONT_SIZE.small },
  hint: { marginTop: SPACING.sm, fontSize: FONT_SIZE.small, textAlign: 'center' },
  centerContent: { justifyContent: 'center' },
  centerText: { textAlign: 'center' },
  outlined: { borderWidth: 1 },
  alertText: { marginTop: SPACING.md, fontSize: FONT_SIZE.title },
  axisCell: { alignItems: 'center' },
});

export const MetalDetectorScreen: React.FC = () => {
  const wide = useWideLayout();
  const { colors: base } = useTheme();
  const colors = useEmergencyColors(base);
  const night = useOffGrid((s) => s.nightRed);
  const [mag, setMag] = useState<{ x: number; y: number; z: number; magnitude: number } | null>(null);
  const [baseline, setBaseline] = useState<number | null>(null);
  const [sensorError, setSensorError] = useState(false);
  const reducedMotion = useMotionReduced();
  const barAnim = useRef(new Animated.Value(0)).current;
  const accent = night ? NIGHT.accent : HUE.green600;

  useEffect(() => {
    if (!Native) return;
    const em = new NativeEventEmitter(Native);
    const sub = em.addListener('AtlasMagnetometer', (e: { x: number; y: number; z: number; magnitude: number }) => {
      setMag(e);
      const fraction = Math.min(1, e.magnitude / 150);
      Animated.timing(barAnim, { toValue: fraction, duration: reducedMotion ? 0 : 100, useNativeDriver: false }).start();
    });
    Native.startMagnetometer().catch((e: unknown) => { setSensorError(true); logIgnored('Native.startMagnetometer()')(e); });
    return () => {
      sub.remove();
      const stopped = Native.stopMagnetometer?.();
      if (stopped && typeof stopped.catch === 'function') stopped.catch(logIgnored('Native.stopMagnetometer()'));
    };
  }, [barAnim, reducedMotion]);

  if (!Native) {
    return (
      <SafeAreaView style={[uiStyles.flexOne, { backgroundColor: colors.background }]}>
      <ScreenHeader title="Metal Detector" colors={colors} />
        <View style={[uiStyles.content, uiStyles.centerContent]}>
          <Text style={[{ color: colors.textSecondary, ...TYPOGRAPHY.body }, uiStyles.centerText]}>
            Magnetometer not available on this device.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const magnitude = mag?.magnitude ?? 0;
  const delta = baseline !== null ? magnitude - baseline : null;
  const alert = alertLabel(magnitude, baseline);

  const barWidth = barAnim.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] });
  const barColor = alert.color;

  return (
    <SafeAreaView style={[uiStyles.flexOne, { backgroundColor: colors.background }]}>
      <ScreenBackground screenKey="MetalDetector" />
      <ScreenHeader title="Metal Detector" colors={colors} />
      <ScrollView contentContainerStyle={[uiStyles.content, wide.column]}>
        <View style={[uiStyles.meterBar, uiStyles.outlined, { backgroundColor: colors.surface, borderColor: colors.border }]} accessible accessibilityRole="progressbar" accessibilityLabel="Magnetic field strength" accessibilityValue={{ min: 0, max: 150, now: Math.min(150, magnitude) }}>
          <Animated.View style={[uiStyles.meterFill, { width: barWidth, backgroundColor: barColor }]} />
        </View>
        <Text style={[{ color: colors.text, ...TYPOGRAPHY.body }, uiStyles.meterValue]}>
          {mag ? `${magnitude.toFixed(1)}` : '--'}
        </Text>
        <Text style={[{ color: colors.textSecondary, ...TYPOGRAPHY.bodySmall }, uiStyles.topTight]} testID="metal-status">
          {sensorError && !mag ? 'The magnetometer did not start. Close other apps and open this screen again.' : mag ? 'µT total field' : 'Starting…'}
        </Text>
        {delta !== null && (
          <Text style={[{ color: colors.text, ...TYPOGRAPHY.body }, uiStyles.meterLabel]}>
            {delta >= 0 ? '+' : ''}{delta.toFixed(1)} µT from baseline
          </Text>
        )}
        <Text style={[{ color: alert.color, ...TYPOGRAPHY.body }, uiStyles.alertText]}>
          {alert.text}
        </Text>
        <View style={uiStyles.actionRow}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Set baseline"
            onPress={() => setBaseline(magnitude)}
            style={[uiStyles.button, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Icon name="target" size={16} color={accent} />
            <Text style={[{ color: colors.text, marginTop: SPACING.xs }, uiStyles.buttonText]}>Set baseline</Text>
          </TouchableOpacity>
          {baseline !== null && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Clear baseline"
              onPress={() => setBaseline(null)}
              style={[uiStyles.button, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Icon name="x" size={16} color={colors.textMuted} />
              <Text style={[{ color: colors.textMuted, marginTop: SPACING.xs }, uiStyles.buttonText]}>Clear</Text>
            </TouchableOpacity>
          )}
        </View>
        {mag && (
          <View style={[uiStyles.infoCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[{ color: colors.textSecondary }, uiStyles.infoTitle]}>RAW FIELD (µT)</Text>
            <View style={uiStyles.spreadRow}>
              {(['x', 'y', 'z'] as const).map((axis) => (
                <View key={axis} style={uiStyles.axisCell}>
                  <Text style={{ color: colors.textMuted, ...TYPOGRAPHY.label }}>{axis.toUpperCase()}</Text>
                  <Text style={[{ color: colors.text }, uiStyles.small]}>{mag[axis].toFixed(1)}</Text>
                </View>
              ))}
            </View>
          </View>
        )}
        <Text style={[{ color: colors.textMuted }, uiStyles.hint]}>
          Earth's field is 25-65 µT. Metal objects disturb the local field above that range.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
};

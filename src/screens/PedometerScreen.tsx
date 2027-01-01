import { logIgnored } from '../utils/logIgnored';
import React, { useCallback, useEffect, useState } from 'react';
import {
  NativeEventEmitter,
  NativeModules,
  PermissionsAndroid,
  Platform,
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
import { useEmergencyColors } from '../atlasTools/offGrid';
import { ScreenBackground } from '../components/ScreenBackground';
import { ScreenHeader } from '../components/ScreenHeader';
import { TYPOGRAPHY, SPACING , FONT_SIZE } from '../constants';
import { SIZES } from '../design/tokens';
import { fmtDistance, useUnits } from '../atlasTools/units';

const Native: any = NativeModules.AtlasSensor;

const STRIDE_M = 0.762;
const KCAL_PER_STEP = 0.04;

const uiStyles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flex: 1, alignItems: 'center', paddingVertical: SPACING.xxl, paddingHorizontal: SPACING.lg },
  steps: { fontSize: FONT_SIZE.display5xl },
  subtitle: { marginTop: SPACING.xs },
  statsRow: { flexDirection: 'row', marginTop: SPACING.xxl, gap: SPACING.xl, flexWrap: 'wrap', justifyContent: 'center' },
  statCard: { alignItems: 'center', padding: SPACING.lg, borderRadius: 10, borderWidth: 1, minWidth: 120 },
  statValue: { fontSize: FONT_SIZE.displayLg, marginTop: 6 },
  controlsRow: { marginTop: SPACING.xl, flexDirection: 'row', gap: SPACING.md },
  controlButton: { paddingHorizontal: SPACING.xl, paddingVertical: SPACING.md, borderRadius: 10, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: SPACING.sm, borderWidth: 1, minHeight: SIZES.touchTarget },
  controlText: { fontSize: FONT_SIZE.bodyLarge },
  centerContent: { justifyContent: 'center' },
  centerText: { textAlign: 'center' },
});

export const PedometerScreen: React.FC = () => {
  const wide = useWideLayout();
  const units = useUnits();
  const { colors: base } = useTheme();
  const colors = useEmergencyColors(base);
  const [steps, setSteps] = useState(0);
  const [available, setAvailable] = useState<boolean | null>(null);
  const emRef = React.useRef<NativeEventEmitter | null>(null);
  const subRef = React.useRef<any>(null);

  const startCounting = useCallback(async () => {
    if (!Native) { setAvailable(false); return; }
    try {
      if (Platform.OS === 'android' && Platform.Version >= 29) {
        const granted = await PermissionsAndroid.request(
          'android.permission.ACTIVITY_RECOGNITION' as any,
          { title: 'Activity Recognition', message: 'The step counter needs motion tracking permission.', buttonPositive: 'Allow' },
        );
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) { setAvailable(false); return; }
      }
      const ok = await Native.startPedometer().catch(() => false);
      setAvailable(!!ok);
      if (!ok) return;
      const em = new NativeEventEmitter(Native);
      emRef.current = em;
      subRef.current = em.addListener('AtlasPedometer', (e: { steps: number }) => {
        setSteps(e.steps);
      });
    } catch {
      // A refused permission or a missing sensor shows the honest unavailable state instead of an endless start.
      setAvailable(false);
    }
  }, []);

  const stopCounting = useCallback(() => {
    subRef.current?.remove();
    subRef.current = null;
    try {
      const stopped = Native?.stopPedometer?.();
      if (stopped && typeof stopped.catch === 'function') stopped.catch(logIgnored('Native?.stopPedometer()'));
    } catch (skippedError) { /* the sensor may already be stopped */ logIgnored('Pedometer stop')(skippedError); }
  }, []);

  useEffect(() => {
    startCounting();
    return () => stopCounting();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const reset = useCallback(async () => {
    stopCounting();
    setSteps(0);
    await startCounting();
  }, [startCounting, stopCounting]);

  if (available === false) {
    return (
      <SafeAreaView style={[uiStyles.screen, { backgroundColor: colors.background }]}>
      <ScreenHeader title="Step Counter" colors={colors} />
        <View style={[uiStyles.content, uiStyles.centerContent]}>
          <Text style={[{ color: colors.textSecondary, ...TYPOGRAPHY.body }, uiStyles.centerText]}>
            Step counting is not available on this device.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const distM = steps * STRIDE_M;
  const kcal = steps * KCAL_PER_STEP;

  return (
    <SafeAreaView style={[uiStyles.screen, { backgroundColor: colors.background }]}>
      <ScreenBackground screenKey="Pedometer" />
      <ScreenHeader title="Step Counter" colors={colors} />
      <ScrollView contentContainerStyle={[uiStyles.content, wide.column]}>
        <Text style={[{ color: colors.text, ...TYPOGRAPHY.body }, uiStyles.steps]}>
          {steps.toLocaleString()}
        </Text>
        <Text style={[{ color: colors.textSecondary, ...TYPOGRAPHY.bodySmall }, uiStyles.subtitle]}>
          steps this session
        </Text>
        <View style={uiStyles.statsRow}>
          <View style={[uiStyles.statCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={{ color: colors.textSecondary, ...TYPOGRAPHY.label }}>DISTANCE</Text>
            <Text style={[{ color: colors.text }, uiStyles.statValue]}>{fmtDistance(distM, units.imperial)}</Text>
          </View>
          <View style={[uiStyles.statCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={{ color: colors.textSecondary, ...TYPOGRAPHY.label }}>CALORIES</Text>
            <Text style={[{ color: colors.text }, uiStyles.statValue]}>{kcal.toFixed(1)} kcal</Text>
          </View>
        </View>
        <View style={[uiStyles.controlsRow, { marginTop: SPACING.xl }]}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Reset step count"
            onPress={reset}
            style={[uiStyles.controlButton, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Icon name="refresh-cw" size={16} color={colors.text} />
            <Text style={[{ color: colors.text }, uiStyles.controlText]}>Reset</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

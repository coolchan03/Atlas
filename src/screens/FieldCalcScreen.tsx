import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { ScreenHeader } from '../components/ScreenHeader';
import { useWideLayout } from '../hooks/useWideLayout';
import { TYPOGRAPHY, SPACING } from '../constants';
import { SOLAR_DERATE, fresnelRadiusM, requiredClearanceM, solarPanelWatts } from '../atlasTools/fieldCalc';
import { headingDrift } from '../atlasTools/navDrift';
import { CopyButton } from '../components/CopyButton';

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: SPACING.lg, paddingBottom: SPACING.xxl },
  section: { borderWidth: 1, borderRadius: 10, padding: SPACING.lg, marginBottom: SPACING.lg },
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, marginTop: SPACING.sm },
  note: { marginTop: SPACING.sm },
});

type Colors = ReturnType<typeof useTheme>['colors'];

const numberOr = (raw: string, fallback: number): number => {
  const n = Number(raw);
  return raw.trim() === '' ? fallback : n;
};

const Field: React.FC<{ label: string; value: string; onChange: (v: string) => void; colors: Colors; testID: string }> = ({ label, value, onChange, colors, testID }) => (
  <View>
    <Text style={{ color: colors.textSecondary, ...TYPOGRAPHY.label, marginTop: SPACING.sm }}>{label}</Text>
    <TextInput accessibilityLabel={label} testID={testID} value={value} onChangeText={onChange} keyboardType="decimal-pad"
      style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]} />
  </View>
);

const SolarSection: React.FC<{ colors: Colors }> = ({ colors }) => {
  const [dailyWh, setDailyWh] = useState('1000');
  const [sunHours, setSunHours] = useState('4');
  const watts = solarPanelWatts(numberOr(dailyWh, NaN), numberOr(sunHours, NaN));
  return (
    <View style={[styles.section, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <Text accessibilityRole="header" style={{ color: colors.text, ...TYPOGRAPHY.h3 }}>Solar panel size</Text>
      <Field label="Energy used per day (Wh)" value={dailyWh} onChange={setDailyWh} colors={colors} testID="solar-wh" />
      <Field label="Peak sun hours per day" value={sunHours} onChange={setSunHours} colors={colors} testID="solar-sun" />
      <Text accessibilityLiveRegion="polite" testID="solar-result" style={{ color: colors.primary, ...TYPOGRAPHY.h2, marginTop: SPACING.md }}>
        {Number.isFinite(watts) ? `${Math.ceil(watts)} W panel` : 'Enter a positive number for each field'}
      </Text>
      <CopyButton text={Number.isFinite(watts) ? `${Math.ceil(watts)} W panel` : ''} testID="solar-copy" />
      <Text style={[styles.note, { color: colors.textSecondary, ...TYPOGRAPHY.bodySmall }]}>
        {`Formula: panel W = energy per day / (sun hours x ${SOLAR_DERATE}). The ${SOLAR_DERATE} derate covers heat, dust, wiring and charge losses.`}
      </Text>
      <Text style={[styles.note, { color: colors.textMuted, ...TYPOGRAPHY.meta }]}>
        Limits: uses one average sun figure, so cloudy weeks need more panel. Winter sun hours are often much lower than summer.
      </Text>
    </View>
  );
};

const RadioSection: React.FC<{ colors: Colors }> = ({ colors }) => {
  const [distance, setDistance] = useState('10');
  const [ghz, setGhz] = useState('2.4');
  const d = numberOr(distance, NaN);
  const f = numberOr(ghz, NaN);
  const zone = fresnelRadiusM(d / 2, d / 2, f);
  const clearance = requiredClearanceM(d, f);
  return (
    <View style={[styles.section, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <Text accessibilityRole="header" style={{ color: colors.text, ...TYPOGRAPHY.h3 }}>Radio line of sight</Text>
      <Field label="Path length (km)" value={distance} onChange={setDistance} colors={colors} testID="radio-km" />
      <Field label="Frequency (GHz)" value={ghz} onChange={setGhz} colors={colors} testID="radio-ghz" />
      <Text accessibilityLiveRegion="polite" testID="radio-result" style={{ color: colors.primary, ...TYPOGRAPHY.h2, marginTop: SPACING.md }}>
        {Number.isFinite(zone) ? `Clear ${clearance.toFixed(1)} m at the midpoint` : 'Enter a positive length and frequency'}
      </Text>
      <CopyButton text={Number.isFinite(zone) ? `Clear ${clearance.toFixed(1)} m at the midpoint` : ''} testID="radio-copy" />
      <Text style={[styles.note, { color: colors.textSecondary, ...TYPOGRAPHY.bodySmall }]}>
        {'Formula: first Fresnel radius r = sqrt(lambda x d1 x d2 / (d1 + d2)), with lambda = 0.2998 / GHz m. Keep 60% of r clear.'}
      </Text>
      <Text style={[styles.note, { color: colors.textMuted, ...TYPOGRAPHY.meta }]}>
        Limits: flat ground only. Hills, trees, buildings and Earth curvature on long paths are not included. Check the path on a map.
      </Text>
    </View>
  );
};

const DriftSection: React.FC<{ colors: Colors }> = ({ colors }) => {
  const [metres, setMetres] = useState('1000');
  const [degrees, setDegrees] = useState('5');
  const drift = headingDrift(numberOr(metres, NaN), numberOr(degrees, NaN));
  return (
    <View style={[styles.section, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <Text accessibilityRole="header" style={{ color: colors.text, ...TYPOGRAPHY.h3 }}>Navigation drift</Text>
      <Field label="Distance walked on one heading (m)" value={metres} onChange={setMetres} colors={colors} testID="drift-m" />
      <Field label="Heading error (degrees)" value={degrees} onChange={setDegrees} colors={colors} testID="drift-deg" />
      <Text accessibilityLiveRegion="polite" testID="drift-result" style={{ color: colors.primary, ...TYPOGRAPHY.h2, marginTop: SPACING.md }}>
        {drift ? `${Math.abs(drift.sideways).toFixed(0)} m off the line` : 'Enter a distance and an error from -180 to 180'}
      </Text>
      <CopyButton text={drift ? `${Math.abs(drift.sideways).toFixed(0)} m off the line` : ''} testID="drift-copy" />
      <Text style={[styles.note, { color: colors.textSecondary, ...TYPOGRAPHY.bodySmall }]}>
        {'Formula: sideways = distance x sin(heading error). The error is taken as the same over the whole leg.'}
      </Text>
      <Text style={[styles.note, { color: colors.textMuted, ...TYPOGRAPHY.meta }]}>
        Limits: a compass error changes with metal and position. A current or wind pushes the course too, and is not included.
      </Text>
    </View>
  );
};

/** Offline calculators. Each shows its formula and limits next to the result. */
export const FieldCalcScreen: React.FC = () => {
  const { colors } = useTheme();
  const wide = useWideLayout(960);
  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <ScreenHeader title="Field calculators" colors={colors} />
      <ScrollView contentContainerStyle={[styles.content, wide.column]} keyboardShouldPersistTaps="handled">
        <SolarSection colors={colors} />
        <RadioSection colors={colors} />
        <DriftSection colors={colors} />
      </ScrollView>
    </SafeAreaView>
  );
};

import React from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { useOffGrid, setOffGrid } from '../atlasTools/offGrid';
import { NIGHT } from '../design/hues';
import { FONT_SIZE } from '../constants';

const BACKGROUNDCOLOR_3A0A0A = NIGHT.panel;
const COLOR_FFB4B4 = NIGHT.text;
const COLOR_E89A9A = NIGHT.textMuted;
const uiStyles = StyleSheet.create({
  card: { borderRadius: 12, padding: 14, marginBottom: 14 },
  row: { flexDirection: 'row', alignItems: 'center' },
  textColumn: { flex: 1, paddingRight: 10 },
  title: { fontSize: FONT_SIZE.subtitle, fontWeight: '400' },
  description: { fontSize: FONT_SIZE.compact, lineHeight: 18, marginTop: 2 },
  nightRow: { flexDirection: 'row', alignItems: 'center', marginTop: 10 },
  nightLabel: { flex: 1 },
  nightText: { fontSize: FONT_SIZE.compact },
});


/** Home: one switch for emergency / off-grid use. */
export function OffGridCard() {
  const { colors } = useTheme();
  const on = useOffGrid((s) => s.on);
  const night = useOffGrid((s) => s.nightRed);
  const setNight = useOffGrid((s) => s.setNightRed);
  return (
    <View style={[{ backgroundColor: on ? BACKGROUNDCOLOR_3A0A0A : colors.surface }, uiStyles.card]}>
      <View style={uiStyles.row}>
        <View style={uiStyles.textColumn}>
          <Text style={[{ color: on ? COLOR_FFB4B4 : colors.text }, uiStyles.title]}>Off-grid mode {on ? '· ON' : ''}</Text>
          <Text style={[{ color: on ? COLOR_E89A9A : colors.textSecondary }, uiStyles.description]}>
            Atlas agent on, no internet tools, low-battery mode on. Everything still works offline.
          </Text>
        </View>
        <Switch accessibilityLabel="Off-grid mode" value={on} onValueChange={setOffGrid} />
      </View>
      <View style={uiStyles.nightRow}>
        <Text style={[uiStyles.nightLabel, { color: on ? COLOR_E89A9A : colors.textSecondary }, uiStyles.nightText]}>Red night screens (protects night vision, saves battery)</Text>
        <Switch accessibilityLabel="Red night screens (protects night vision, saves battery)" value={night} onValueChange={setNight} />
      </View>
    </View>
  );
}

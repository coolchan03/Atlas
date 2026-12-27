import React from 'react';
import { StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { useLowPower, checkBatteryNow, batteryModel } from '../atlasTools/lowPower';
import { useThermal } from '../atlasTools/thermalState';
import { useAppStore } from '../stores/appStore';
import { ModelChips } from './ModelChips';
import { FONT_SIZE } from '../constants';


/** Settings card for low-battery mode. */
export function LowPowerCard() {
  const { colors } = useTheme();
  const s = useLowPower();
  const hot = useThermal((x) => x.hot);
  const models = useAppStore((x) => x.downloadedModels);
  const best = s.enabled && !s.modelId ? batteryModel() : null;
  const bestName = best ? models.find((m) => m.id === best.id)?.name : null;
  return (
    <View style={[st.card, { backgroundColor: colors.surface }]}>
      <View style={[st.row, st.gap]}>
        <View style={st.flexOne}>
          <Text style={[st.h, { color: colors.text }]}>Heat guard</Text>
          <Text style={[st.p, { color: colors.textSecondary }]}>
            Off unless you switch it on. When on and the phone gets hot, answers are kept short until it cools, which lets it cool faster.
            {hot && s.heatGuard ? '  ACTIVE NOW: the phone is hot.' : ''}
          </Text>
        </View>
        <Switch value={s.heatGuard} onValueChange={(v) => s.set({ heatGuard: v })} accessibilityLabel="Heat guard" />
      </View>
      <View style={st.row}>
        <View style={st.flexOne}>
          <Text style={[st.h, { color: colors.text }]}>Low-battery mode</Text>
          <Text style={[st.p, { color: colors.textSecondary }]}>
            Below {s.threshold}% (not charging): smaller model, short answers, hands-free off.
            {s.battery !== null ? `  Battery now: ${s.battery}%${s.charging ? ' (charging)' : ''}.` : ''}
            {s.enabled && s.active ? '  ACTIVE NOW.' : ''}
            {'  Always on in off-grid mode.'}
          </Text>
        </View>
        <Switch value={s.enabled} onValueChange={(v) => { s.set({ enabled: v }); setTimeout(() => checkBatteryNow(), 100); }} accessibilityLabel="Low-battery mode" />
      </View>
      {s.enabled && (
        <>
          <Text style={[st.label, { color: colors.textSecondary }]}>Turn on at</Text>
          <View style={st.row}>
            {[10, 15, 20, 30, 40].map((n) => (
              <TouchableOpacity key={n} onPress={() => s.set({ threshold: n })} accessibilityRole="button" accessibilityLabel={`Turn on at ${n}%`}
                accessibilityState={{ selected: s.threshold === n }} style={[st.pill, { backgroundColor: s.threshold === n ? colors.primary : colors.background }]}>
                <Text style={{ color: s.threshold === n ? colors.onPrimary : colors.text }}>{n}%</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={[st.label, { color: colors.textSecondary }]}>Answer length limit</Text>
          <View style={st.row}>
            {[128, 256, 512].map((n) => (
              <TouchableOpacity key={n} onPress={() => s.set({ maxTokens: n })} accessibilityRole="button" accessibilityLabel={`Answer length limit ${n} tokens`}
                accessibilityState={{ selected: s.maxTokens === n }} style={[st.pill, { backgroundColor: s.maxTokens === n ? colors.primary : colors.background }]}>
                <Text style={{ color: s.maxTokens === n ? colors.onPrimary : colors.text }}>{n} tokens</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={[st.label, { color: colors.textSecondary }]}>Switch to this smaller model</Text>
          <ModelChips value={s.modelId} onChange={(id) => s.set({ modelId: id })} colors={colors} emptyLabel="Automatic" />
          {!s.modelId && (
            <Text style={[st.p, { color: colors.textMuted }]}>
              {bestName ? `Automatic: switches to ${bestName} (${best!.why}).` : 'Automatic: picks your fastest model once Atlantis has timed a few answers.'}
            </Text>
          )}
        </>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  card: { borderRadius: 10, padding: 14, marginBottom: 14 },
  flexOne: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  gap: { marginBottom: 14 },
  h: { fontSize: FONT_SIZE.bodyLarge, fontWeight: '400' },
  p: { fontSize: FONT_SIZE.compact, lineHeight: 18, marginTop: 4 },
  label: { fontSize: FONT_SIZE.small, marginTop: 12, marginBottom: 6, textTransform: 'uppercase' },
  pill: { paddingHorizontal: 12, paddingVertical: 7, minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: 16 },
});

/**
 * Settings presets (audit H28): Simple, Standard and Advanced buttons that change only the noisy controls (reply
 * detail, thinking, step planner, tool trimming and safe mode). The current mix shows as Custom when changed by hand.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { useAppStore } from '../stores/appStore';
import { SETTINGS_PRESETS, presetFor, presetValuesOf, type SettingsPreset } from '../settings/presets';

export const SettingsPresetsCard: React.FC = () => {
  const { colors } = useTheme();
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const active = presetFor(presetValuesOf(settings));
  const apply = (preset: SettingsPreset) => updateSettings(preset.patch as any);
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="settings-presets">
      <View style={styles.head}>
        <Icon name="sliders" size={SIZES.icon.sm} color={colors.primary} />
        <Text style={[styles.title, { color: colors.text }]}>Quick setup</Text>
      </View>
      <Text style={[styles.note, { color: colors.textSecondary }]}>
        Changes only reply detail, thinking, step planning, tool trimming and tools on or off. Models, data, privacy and appearance stay as they are.
      </Text>
      <View style={styles.row}>
        {SETTINGS_PRESETS.map((preset) => {
          const on = active === preset.id;
          return (
            <TouchableOpacity
              key={preset.id}
              testID={`settings-preset-${preset.id}`}
              accessibilityRole="button"
              accessibilityLabel={`${preset.label} preset`}
              accessibilityHint={preset.description}
              accessibilityState={{ selected: on }}
              onPress={() => apply(preset)}
              style={[styles.pill, { backgroundColor: on ? colors.primary : colors.background, borderColor: on ? colors.primary : colors.border }]}
            >
              <Text style={[styles.pillText, { color: on ? colors.surface : colors.text }]}>{preset.label}</Text>
            </TouchableOpacity>
          );
        })}
        {active === 'custom' && <Text style={[styles.custom, { color: colors.textMuted }]} testID="settings-preset-custom">Custom</Text>}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, marginBottom: SPACING.lg, gap: SPACING.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  title: { ...TYPOGRAPHY.body },
  note: { ...TYPOGRAPHY.meta },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: SPACING.sm },
  pill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, minHeight: 36, justifyContent: 'center' },
  pillText: { ...TYPOGRAPHY.label },
  custom: { ...TYPOGRAPHY.meta },
});

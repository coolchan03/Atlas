/**
 * Identity & Mascots settings (blueprint C06): choose how much character art appears, hide large mascot
 * illustrations, and turn state-change animation on or off. Reduced motion still wins.
 */
import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import type { CharacterIdentityAppearance } from '../theme/appearance';
import { mascotModeFor } from '../theme/polish';

export type { CharacterArtMode, CharacterIdentityAppearance } from '../theme/appearance';

interface Props {
  appearance: CharacterIdentityAppearance;
  onChange: (patch: CharacterIdentityAppearance) => void;
}

interface Option<T> { id: T; name: string; hint?: string }

function Chips<T extends string | boolean>({ options, value, onPick, testID }: {
  options: Array<Option<T>>;
  value: T;
  onPick: (value: T) => void;
  testID: string;
}) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.chips}>
      {options.map((option) => {
        const on = option.id === value;
        return (
          <TouchableOpacity
            key={String(option.id)}
            testID={`${testID}-${String(option.id)}`}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => onPick(option.id)}
            style={[styles.chip, on && styles.chipOn]} accessibilityLabel={`${option.name}${option.hint ? `. ${option.hint}` : ""}`}>
            <Text style={[styles.chipText, on && styles.chipTextOn]}>{option.name}</Text>
            {!!option.hint && <Text style={styles.chipHint}>{option.hint}</Text>}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export const CharacterIdentitySettings: React.FC<Props> = ({ appearance, onChange }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const mode = appearance.characterArtMode ?? 'standard';
  const mascotMode = mascotModeFor(appearance);
  const motionOn = appearance.characterMotion !== false;
  return (
    <View testID="appearance-identity">
      <Text style={styles.label}>Illustration density</Text>
      <Chips
        testID="identity-mode"
        value={mode}
        onPick={(characterArtMode) => onChange({ characterArtMode })}
        options={[
          { id: 'full', name: 'Full illustrations', hint: 'More character art on cards and empty states' },
          { id: 'standard', name: 'Standard portraits', hint: 'A balanced amount of art' },
          { id: 'minimal', name: 'Minimal identity', hint: 'Smaller art that keeps Shelly visible' },
        ]}
      />
      <Text style={styles.note}>This changes the size and number of illustrations. Status text stays visible in every mode.</Text>

      <Text style={styles.label}>Shelly mascot illustrations</Text>
      <Chips
        testID="identity-mascot-visible"
        value={mascotMode === 'full' ? 'on' : mascotMode === 'minimal' ? 'off' : 'hidden'}
        onPick={(value) => onChange(value === 'on'
          ? { mascotMode: 'full', mascotVisible: true }
          : value === 'off'
            ? { mascotMode: 'minimal', mascotVisible: false }
            : { mascotMode: 'hidden', mascotVisible: false, characterArtMode: 'minimal' })}
        options={[{ id: 'on', name: 'On' }, { id: 'off', name: 'Off', hint: 'Keep small portraits and agent art' }, { id: 'hidden', name: 'Hidden', hint: 'No Shelly art' }]}
      />

      <Text style={styles.label}>Animate state changes</Text>
      <Chips
        testID="identity-motion"
        value={motionOn ? 'on' : 'off'}
        onPick={(value) => onChange({ characterMotion: value === 'on' })}
        options={[{ id: 'on', name: 'On' }, { id: 'off', name: 'Off' }]}
      />
      <Text style={styles.note}>When Motion in Appearance is set to Reduced, state animations stay off.</Text>

      <View style={[styles.pack, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Icon name="image" size={16} color={colors.primary} />
        <View style={styles.packText}>
          <Text style={[styles.packTitle, { color: colors.text }]}>Current visual pack</Text>
          <Text testID="identity-pack" style={styles.packValue}>Shelly illustrated pack</Text>
        </View>
      </View>
      <Text style={styles.note}>Custom artwork for one agent is set in Agents, then Edit, then Portrait.</Text>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  label: { ...TYPOGRAPHY.label, color: colors.textSecondary, marginTop: SPACING.md, marginBottom: SPACING.sm, textTransform: 'uppercase' as const },
  note: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted, marginTop: SPACING.xs },
  chips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.sm },
  chip: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs, borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, maxWidth: '100%' as const },
  chipOn: { borderColor: colors.primary, backgroundColor: colors.surface },
  chipText: { ...TYPOGRAPHY.bodySmall, color: colors.text, flexShrink: 0 },
  chipTextOn: { color: colors.primary },
  chipHint: { ...TYPOGRAPHY.metaSmall, color: colors.textMuted, flexShrink: 1 },
  pack: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm, borderWidth: 1, borderRadius: 8, padding: SPACING.md, marginTop: SPACING.md },
  packText: { flex: 1 },
  packTitle: { ...TYPOGRAPHY.label, color: colors.text },
  packValue: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary },
});

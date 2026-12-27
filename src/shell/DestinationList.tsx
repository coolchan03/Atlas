/**
 * A list of places to go: icon, name, one line of description, and a chevron. Used by More, Agents and the desktop
 * sidebar's overflow, so every "list of destinations" looks and behaves the same. Rows are at least one touch target
 * tall (48dp on touch screens), labelled for screen readers and focusable with a keyboard.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SIZES, SPACING, TYPOGRAPHY, radius } from '../design/tokens';

export interface Destination {
  id: string;
  title: string;
  description?: string;
  icon: string;
  onPress: () => void;
  /** Draws the row in the theme's error colour (the emergency shortcut). */
  urgent?: boolean;
}

export const DestinationList: React.FC<{ items: Destination[]; heading?: string; testID?: string }> = ({ items, heading, testID }) => {
  const { colors, shape } = useTheme();
  if (!items.length) return null; // an empty group (for example Settings while it sits on the bar) takes no space
  return (
    <View testID={testID} style={styles.group}>
      {heading ? <Text accessibilityRole="header" style={[styles.heading, { color: colors.textMuted }]}>{heading}</Text> : null}
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius('lg', shape.radius) }]}>
        {items.map((d, i) => (
          <Pressable key={d.id} testID={`dest-${d.id}`} onPress={d.onPress} accessibilityRole="button"
            accessibilityLabel={d.title} accessibilityHint={d.description}
            style={({ pressed, hovered, focused }: any) => [
              styles.row,
              i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider },
              (pressed || hovered) && { backgroundColor: colors.surfaceHover },
              focused && { borderColor: colors.borderFocus, borderWidth: 2 },
            ]}>
            <Icon name={d.icon} size={SIZES.icon.md} color={d.urgent ? colors.error : colors.primary} />
            <View style={styles.text}>
              <Text style={[styles.title, { color: d.urgent ? colors.error : colors.text }]}>{d.title}</Text>
              {d.description ? <Text style={[styles.desc, { color: colors.textSecondary }]} numberOfLines={2}>{d.description}</Text> : null}
            </View>
            <Icon name="chevron-right" size={SIZES.icon.sm} color={colors.textMuted} />
          </Pressable>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  group: { marginBottom: SPACING.xl },
  heading: { ...TYPOGRAPHY.label, textTransform: 'uppercase', marginBottom: SPACING.sm, marginLeft: SPACING.xs },
  card: { borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: { minHeight: SIZES.touchTarget, flexDirection: 'row', alignItems: 'center', gap: SPACING.md, paddingHorizontal: SPACING.lg, paddingVertical: SPACING.md },
  text: { flex: 1 },
  title: { ...TYPOGRAPHY.body },
  desc: { ...TYPOGRAPHY.bodySmall, marginTop: 2 },
});

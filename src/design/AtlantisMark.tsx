/**
 * The Atlantis mark: the supplied icon picture (the navy tile with the silver temple-column A and scallop shell).
 *
 * - variant "tile": the app icon as a rounded square.
 * - variant "round": the same on a circle, for round launcher spots and avatars.
 * - variant "glyph": the same picture at small sizes in top bars, sidebars, splash and about screens.
 *
 * The picture is used on purpose: the earlier traced single-colour vector is no longer shown anywhere.
 */
import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { TYPOGRAPHY, SPACING } from './tokens';

export const BRAND = { navy: '#0C1B32', navyLight: '#1E3A5F', silver: '#E6ECF2', name: 'Atlantis' } as const;

interface MarkProps {
  size?: number;
  variant?: 'tile' | 'round' | 'glyph';
  /** Kept for callers that tint a glyph; the picture keeps its own colours. */
  color?: string;
  accessibilityLabel?: string;
}

const ICON = require('../assets/logo.png');

export const AtlantisMark: React.FC<MarkProps> = ({ size = 32, variant = 'glyph', accessibilityLabel = 'Atlantis' }) => {
  const radius = variant === 'round' ? size / 2 : Math.round(size * 0.22);
  return (
    <View
      accessible={!!accessibilityLabel}
      accessibilityRole={accessibilityLabel ? 'image' : undefined}
      accessibilityLabel={accessibilityLabel || undefined}
      testID="atlantis-mark"
      style={{ width: size, height: size }}
    >
      <Image source={ICON} style={[styles.image, { borderRadius: radius }]} resizeMode="cover" />
    </View>
  );
};

/** The symbol with the name beside it, for the desktop sidebar header, the phone top bar, splash and about screens. */
export const AtlantisWordmark: React.FC<{ size?: number; showName?: boolean; color?: string }> = ({ size = 24, showName = true, color }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.row} accessibilityRole="header" accessibilityLabel={BRAND.name}>
      <AtlantisMark size={size} variant="tile" accessibilityLabel="" />
      {showName ? <Text style={[styles.name, { color: color ?? colors.text, fontSize: Math.round(size * 0.7) }]}>{BRAND.name}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  image: { width: '100%', height: '100%' },
  name: { ...TYPOGRAPHY.h2, letterSpacing: 0.4 },
});

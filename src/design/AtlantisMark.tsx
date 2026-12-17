/**
 * The Atlantis symbol, drawn from branding/atlantis-app-icon.png: a temple pediment on two fluted columns that form an "A",
 * sheltering a shell. Vector, so it stays sharp at every size and density.
 *
 * - variant "tile": the app icon (deep sea navy tile, sand mark). Brand colours are fixed here on purpose; a logo is
 *   the one place a colour does not follow the theme.
 * - variant "glyph": the mark alone in one colour (pass the theme's text or primary colour), for top bars, sidebars,
 *   splash and about screens, so it sits in any theme, terminal included.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Line, Path, Polygon, Rect } from 'react-native-svg';
import { useTheme } from '../theme';
import { TYPOGRAPHY, SPACING } from './tokens';

export const BRAND = { navy: '#150A33', sand: '#FBE3B5', name: 'Atlantis' } as const;

interface MarkProps {
  size?: number;
  variant?: 'tile' | 'glyph';
  /** Glyph colour (glyph variant). Defaults to the theme's text colour. */
  color?: string;
  accessibilityLabel?: string;
}

const LEFT_FLUTES = [[35, 36, 16.5, 81], [39, 36, 20.5, 81]];
const RIGHT_FLUTES = [[61, 36, 79.5, 81], [65, 36, 83.5, 81]];
const RIBS = [[44.5, 52], [48.5, 50], [51.5, 50], [55.5, 52]];

export const AtlantisMark: React.FC<MarkProps> = ({ size = 32, variant = 'glyph', color, accessibilityLabel = 'Atlantis' }) => {
  const { colors } = useTheme();
  const ink = variant === 'tile' ? BRAND.sand : color ?? colors.text;
  // The thin cut lines (flutes, shell ribs) take the colour behind the mark.
  const cut = variant === 'tile' ? BRAND.navy : colors.background === 'transparent' ? colors.surface : colors.background;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={accessibilityLabel} style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        {variant === 'tile' ? <Rect x={0} y={0} width={100} height={100} rx={22} fill={BRAND.navy} /> : null}
        <Polygon points="50,9 25,36 75,36" fill={ink} />
        <Polygon points="50,13.5 30.5,34 69.5,34" fill="none" stroke={cut} strokeWidth={0.9} />
        <Polygon points="31,37 43.5,37 24.5,81 11.5,81" fill={ink} />
        <Polygon points="56.5,37 69,37 88.5,81 75.5,81" fill={ink} />
        {[...LEFT_FLUTES, ...RIGHT_FLUTES].map(([x1, y1, x2, y2], i) => (
          <Line key={`f${i}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke={cut} strokeWidth={0.9} />
        ))}
        <Rect x={10} y={82} width={15} height={3.5} fill={ink} />
        <Rect x={75} y={82} width={15} height={3.5} fill={ink} />
        <Path d="M37,58 C35,52 40,49 43,51 C44,46 56,46 57,51 C60,49 65,52 63,58 C60,66 54,72 50,73 C46,72 40,66 37,58 Z" fill={ink} />
        <Rect x={45} y={73} width={10} height={3} rx={1.5} fill={ink} />
        {RIBS.map(([x, y], i) => <Line key={`r${i}`} x1={50} y1={72} x2={x} y2={y} stroke={cut} strokeWidth={0.8} />)}
      </Svg>
    </View>
  );
};

/** The symbol with the name beside it, for the desktop sidebar header, the phone top bar, splash and about screens. */
export const AtlantisWordmark: React.FC<{ size?: number; showName?: boolean; color?: string }> = ({ size = 24, showName = true, color }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.row} accessibilityRole="header" accessibilityLabel={BRAND.name}>
      <AtlantisMark size={size} color={color ?? colors.text} accessibilityLabel="" />
      {showName ? <Text style={[styles.name, { color: color ?? colors.text, fontSize: Math.round(size * 0.7) }]}>{BRAND.name}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  name: { ...TYPOGRAPHY.h2, letterSpacing: 0.4 },
});

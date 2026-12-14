/**
 * Step one of making a widget, next to the describe box: a row of cards to start from. A blank canvas, each starter widget and
 * each saved design; pressing one puts it in the editor (Undo brings the earlier design back).
 */
import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { useTheme } from '../../theme';
import { useCanvasLibrary } from './canvasLibrary';
import { CANVAS_PRESETS, presetDesign } from './canvasPresets';
import { DEFAULT_CANVAS, type CanvasDesign } from './canvasDesign';

interface Props {
  /** Puts the design in the editor; name is what to call it in the note. */
  onUse: (design: CanvasDesign, name: string) => void;
}

const blank = (): CanvasDesign => ({ ...DEFAULT_CANVAS, id: `blank-${Date.now().toString(36)}`, name: 'My widget', tap: undefined, globals: [], layers: [] });

export const StarterPicker: React.FC<Props> = ({ onUse }) => {
  const { colors } = useTheme();
  const saved = useCanvasLibrary((s) => s.saved);
  const cards = [
    { key: 'blank', name: 'Blank', about: 'An empty canvas to build on.', make: blank },
    ...CANVAS_PRESETS.map((p) => ({ key: p.id, name: p.name, about: p.about, make: () => presetDesign(p) })),
    ...saved.map((s) => ({ key: `saved-${s.name}`, name: s.name, about: 'One of your saved designs.', make: () => s.design })),
  ];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} keyboardShouldPersistTaps="handled">
      {cards.map((c) => (
        <TouchableOpacity key={c.key} onPress={() => onUse(c.make(), c.name)} accessibilityRole="button" accessibilityLabel={`Start from ${c.name}`}
          style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`canvas-pick-${c.key}`}>
          <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>{c.name}</Text>
          <Text style={[styles.about, { color: colors.textMuted }]} numberOfLines={3}>{c.about}</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  row: { gap: SPACING.sm, paddingVertical: SPACING.xs },
  card: { width: 150, borderWidth: 1, borderRadius: 12, padding: SPACING.sm, gap: SPACING.xs },
  name: { ...TYPOGRAPHY.body },
  about: { ...TYPOGRAPHY.meta },
});

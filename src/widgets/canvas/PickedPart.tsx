/**
 * Shown under the preview when a part of the widget is tapped: the changes most wanted for that part (its words, its color, its
 * size, its picture), plus copy and delete. Every other field of the part is under Advanced, Layers.
 */
import React from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Button } from '../../components/Button';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { useTheme } from '../../theme';
import { SWATCHES } from './canvasQuick';
import type { LayerActions } from './LayerEditor';
import type { Layer } from './canvasDesign';

interface Props {
  layer: Layer;
  index: number;
  actions: LayerActions;
  onDone: () => void;
}

/** The part's main color and the change that sets it, or null when it has none or a formula works it out. */
function colorOf(layer: Layer): { value: string; patch: (c: string) => Record<string, unknown> } | null {
  if (layer.f?.color || layer.f?.fill) return null;
  switch (layer.kind) {
    case 'text': case 'icon': case 'progress': case 'chart':
      return layer.color.includes('$') ? null : { value: layer.color, patch: (color) => ({ color }) };
    case 'shape':
      return layer.fill.color.includes('$') ? null : { value: layer.fill.color, patch: (color) => ({ fill: { color } }) };
    default:
      return null;
  }
}

export const PickedPart: React.FC<Props> = ({ layer, index, actions, onDone }) => {
  const { colors } = useTheme();
  const at = [index];
  const color = colorOf(layer);
  const muted = [styles.meta, { color: colors.textMuted }];
  const resize = (factor: number): void => {
    if (layer.kind === 'text') actions.change(at, { size: Math.max(6, Math.min(200, Math.round(layer.size * factor))) });
    else actions.change(at, { scale: Math.max(0.1, Math.min(5, Math.round(layer.scale * factor * 100) / 100)) });
  };
  return (
    <View style={[styles.box, { borderColor: colors.primary }]} testID="canvas-part">
      <View style={styles.row}>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>Picked: {layer.name}</Text>
        <Button title="Done" size="small" variant="outline" onPress={onDone} testID="canvas-part-done" />
      </View>
      {layer.kind === 'text' && (
        <TextInput accessibilityLabel="Text" key={`t-${index}`} defaultValue={layer.text} onChangeText={(text) => actions.change(at, { text })} multiline autoCorrect={false}
          style={[styles.input, { color: colors.text, borderColor: colors.border }]} testID="canvas-part-text" />
      )}
      {layer.kind === 'image' && <Button title="Choose picture" size="small" variant="outline" onPress={() => actions.pickImage(at)} testID="canvas-part-picture" />}
      {color && (
        <View style={styles.row}>
          {SWATCHES.map((c) => {
            const on = color.value.toUpperCase() === c;
            return (
              <TouchableOpacity key={c} onPress={() => actions.change(at, color.patch(c))} accessibilityRole="button" accessibilityLabel={`Color ${c}`}
                accessibilityState={{ selected: on }} testID={`canvas-part-color-${c.slice(1)}`}
                style={[styles.swatch, on && styles.swatchOn, { backgroundColor: c, borderColor: on ? colors.primary : colors.border }]} />
            );
          })}
        </View>
      )}
      <View style={styles.row}>
        <Button title="Smaller" size="small" variant="outline" onPress={() => resize(1 / 1.15)} testID="canvas-part-smaller" />
        <Button title="Bigger" size="small" variant="outline" onPress={() => resize(1.15)} testID="canvas-part-bigger" />
        <Button title="Copy" size="small" variant="outline" onPress={() => actions.duplicate(at)} testID="canvas-part-copy" />
        <Button title="Delete" size="small" variant="outline" onPress={() => actions.remove(at)} testID="canvas-part-delete" />
      </View>
      <Text style={muted}>Every other setting for this part is under Advanced, Layers.</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  box: { gap: SPACING.sm, borderWidth: 1, borderRadius: 12, padding: SPACING.sm },
  title: { ...TYPOGRAPHY.body, flex: 1 },
  meta: { ...TYPOGRAPHY.meta },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: SPACING.sm },
  swatch: { width: 32, height: 32, borderRadius: 16, borderWidth: 1 },
  swatchOn: { borderWidth: 3 },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: 8, padding: SPACING.sm },
});

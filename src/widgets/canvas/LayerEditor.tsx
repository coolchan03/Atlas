/**
 * Edits one layer of the canvas widget by hand: where it sits, its size, turn and opacity, and the one or two things that make
 * it what it is (the text or formula, the color, the icon, the picture, the value), when it shows, and what a tap on it does.
 * Every change goes through the store, which cleans it, so a half-typed number simply keeps the last good value.
 */
import React from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '../../components/Button';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { useTheme } from '../../theme';
import type { Layer } from './canvasDesign';
import { TapPicker } from './TapPicker';

const NUMBERS: Array<{ key: 'x' | 'y' | 'w' | 'h' | 'rotation' | 'opacity'; label: string }> = [
  { key: 'x', label: 'Left' }, { key: 'y', label: 'Top' }, { key: 'w', label: 'Width' }, { key: 'h', label: 'Height' },
  { key: 'rotation', label: 'Turn' }, { key: 'opacity', label: 'Opacity' },
];

/** The text fields a kind of layer offers, beyond the shared numbers. */
function fieldsOf(layer: Layer): Array<{ key: string; label: string; value: string; multiline?: boolean }> {
  switch (layer.kind) {
    case 'text': return [{ key: 'text', label: 'Text or formula', value: layer.text, multiline: true }, { key: 'color', label: 'Color', value: layer.color }, { key: 'size', label: 'Size', value: String(layer.size) }];
    case 'shape': return [{ key: 'fill', label: 'Color', value: layer.fill.color }, { key: 'radius', label: 'Corner radius', value: String(layer.radius) }];
    case 'icon': return [{ key: 'icon', label: 'Icon name', value: layer.icon }, { key: 'color', label: 'Color', value: layer.color }];
    case 'image': return [{ key: 'radius', label: 'Corner radius', value: String(layer.radius) }];
    case 'progress': return [{ key: 'value', label: 'Value or formula', value: layer.value }, { key: 'max', label: 'Out of', value: String(layer.max) }, { key: 'color', label: 'Color', value: layer.color }];
    default: return [];
  }
}

const NUMERIC = new Set(['size', 'radius', 'max']);

/** The patch for one typed field: numbers as numbers, a shape's color into its fill. Null while the number is not complete. */
export function patchFor(layer: Layer, key: string, typed: string): Record<string, unknown> | null {
  if (NUMERIC.has(key) || NUMBERS.some((n) => n.key === key)) {
    const n = Number(typed);
    return typed.trim() === '' || !Number.isFinite(n) ? null : { [key]: n };
  }
  if (key === 'fill' && layer.kind === 'shape') return { fill: { ...layer.fill, color: typed } };
  return { [key]: typed };
}

interface Props {
  layer: Layer;
  index: number;
  count: number;
  onChange: (patch: Record<string, unknown>) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
  onPickImage: () => void;
}

export const LayerEditor: React.FC<Props> = ({ layer, index, count, onChange, onMove, onRemove, onPickImage }) => {
  const { colors } = useTheme();
  const field = [styles.input, { color: colors.text, borderColor: colors.border }];
  const set = (key: string, typed: string): void => { const p = patchFor(layer, key, typed); if (p) onChange(p); };
  return (
    <View style={[styles.box, { borderColor: colors.border }]} testID={`canvas-layer-${index}`}>
      <TextInput value={layer.name} onChangeText={(t) => onChange({ name: t })} style={[field, styles.name]} testID={`canvas-layer-name-${index}`} />
      <Text style={[styles.meta, { color: colors.textMuted }]}>{layer.kind}{layer.hidden ? ', hidden' : ''}{layer.visible ? ', shows by a rule' : ''}</Text>
      <View style={styles.grid}>
        {NUMBERS.map((n) => (
          <View key={n.key} style={styles.cell}>
            <Text style={[styles.meta, { color: colors.textMuted }]}>{n.label}</Text>
            <TextInput defaultValue={String(layer[n.key])} keyboardType="numeric" onChangeText={(t) => set(n.key, t)} style={field} testID={`canvas-layer-${n.key}-${index}`} />
          </View>
        ))}
      </View>
      {fieldsOf(layer).map((f) => (
        <View key={f.key}>
          <Text style={[styles.meta, { color: colors.textMuted }]}>{f.label}</Text>
          <TextInput defaultValue={f.value} multiline={f.multiline} autoCapitalize="none" onChangeText={(t) => set(f.key, t)} style={field} testID={`canvas-layer-${f.key}-${index}`} />
        </View>
      ))}
      <Text style={[styles.meta, { color: colors.textMuted }]}>Show only when (a formula, empty for always)</Text>
      <TextInput defaultValue={layer.visible ?? ''} autoCapitalize="none" autoCorrect={false} placeholder="bi(level) < 20" placeholderTextColor={colors.textMuted}
        onChangeText={(t) => onChange({ visible: t })} style={field} testID={`canvas-layer-visible-${index}`} />
      <TapPicker value={layer.tap} onChange={(tap) => onChange({ tap })} testID={`canvas-layer-tap-${index}`} />
      {layer.kind === 'image' && <Button title={layer.path ? 'Change picture' : 'Choose picture'} variant="outline" size="small" onPress={onPickImage} testID={`canvas-layer-pick-${index}`} />}
      <View style={styles.row}>
        <Button title={layer.hidden ? 'Show' : 'Hide'} variant="outline" size="small" onPress={() => onChange({ hidden: !layer.hidden })} testID={`canvas-layer-hide-${index}`} />
        <Button title="Back" variant="outline" size="small" disabled={index === 0} onPress={() => onMove(-1)} testID={`canvas-layer-back-${index}`} />
        <Button title="Front" variant="outline" size="small" disabled={index === count - 1} onPress={() => onMove(1)} testID={`canvas-layer-front-${index}`} />
        <Button title="Remove" variant="outline" size="small" onPress={onRemove} testID={`canvas-layer-remove-${index}`} />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm, gap: SPACING.xs },
  name: { ...TYPOGRAPHY.body },
  meta: { ...TYPOGRAPHY.meta },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  cell: { width: '30%' },
  input: { borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, ...TYPOGRAPHY.body },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
});

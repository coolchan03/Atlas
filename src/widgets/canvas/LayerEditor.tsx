/**
 * Edits one layer of the canvas widget by hand: where it sits, its size, turn, scale and opacity, the things that make it what it
 * is, formulas that drive any property, when it shows, and what a tap on it does. A group lists the layers inside it, each with
 * its own editor. Every change goes through the store, which cleans it, so a half-typed number simply keeps the last good value.
 */
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '../../components/Button';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { useTheme } from '../../theme';
import type { Layer, LayerKind } from './canvasDesign';
import { TapPicker } from './TapPicker';
import { fieldsOf, formulasText, parseFormulas, patchFor, type Field } from './layerFields';

export { patchFor } from './layerFields';

const NUMBERS: Array<{ key: 'x' | 'y' | 'w' | 'h' | 'rotation' | 'scale' | 'opacity' | 'blur'; label: string }> = [
  { key: 'x', label: 'Left' }, { key: 'y', label: 'Top' }, { key: 'w', label: 'Width' }, { key: 'h', label: 'Height' },
  { key: 'rotation', label: 'Turn' }, { key: 'scale', label: 'Scale' }, { key: 'opacity', label: 'Opacity' }, { key: 'blur', label: 'Blur' },
];
const BLENDS = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'add', 'difference'];
const INSIDE: LayerKind[] = ['shape', 'text', 'icon', 'progress', 'chart'];

export interface LayerActions {
  change: (path: number[], patch: Record<string, unknown>) => void;
  move: (path: number[], direction: -1 | 1) => void;
  remove: (path: number[]) => void;
  duplicate: (path: number[]) => void;
  add: (kind: LayerKind, into: number[]) => void;
  pickImage: (path: number[]) => void;
}

interface Props {
  layer: Layer;
  path: number[];
  count: number;
  selected: boolean;
  actions: LayerActions;
}

const id = (path: number[]): string => path.join('-');

function Choice({ f, onPick, testID }: { f: Field; onPick: (v: string) => void; testID: string }): React.ReactElement {
  return (
    <View style={styles.row}>
      {(f.options ?? []).map((o) => (
        <Button key={o} title={o} size="small" variant={o === f.value ? 'primary' : 'outline'} onPress={() => onPick(o)} testID={`${testID}-${o}`} />
      ))}
    </View>
  );
}

export const LayerEditor: React.FC<Props> = ({ layer, path, count, selected, actions }) => {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const at = id(path);
  const index = path[path.length - 1];
  const field = [styles.input, { color: colors.text, borderColor: colors.border }];
  const muted = [styles.meta, { color: colors.textMuted }];
  const onChange = (p: Record<string, unknown>): void => actions.change(path, p);
  const set = (key: string, typed: string): void => { const p = patchFor(layer, key, typed); if (p) onChange(p); };
  return (
    <View style={[styles.box, { borderColor: selected ? colors.primary : colors.border }]} testID={`canvas-layer-${at}`}>
      <TextInput accessibilityLabel="Layer name" value={layer.name} onChangeText={(t) => onChange({ name: t })} style={[field, styles.name]} testID={`canvas-layer-name-${at}`} />
      <Text style={muted}>{layer.kind}{layer.hidden ? ', hidden' : ''}{layer.visible ? ', shows by a rule' : ''}{layer.f ? ', has formulas' : ''}</Text>
      <View style={styles.grid}>
        {NUMBERS.map((n) => (
          <View key={n.key} style={styles.cell}>
            <Text style={muted}>{n.label}</Text>
            <TextInput accessibilityLabel={n.label} defaultValue={String(layer[n.key])} keyboardType="numeric" onChangeText={(t) => set(n.key, t)} style={field} testID={`canvas-layer-${n.key}-${at}`} />
          </View>
        ))}
      </View>
      {fieldsOf(layer).map((f) => (
        <View key={f.key}>
          <Text style={muted}>{f.label}</Text>
          {f.options ? <Choice f={f} onPick={(v) => onChange({ [f.key]: v })} testID={`canvas-layer-${f.key}-${at}`} /> : (
            <TextInput accessibilityLabel={f.label} defaultValue={f.value} multiline={f.multiline} autoCapitalize="none" autoCorrect={false} onChangeText={(t) => set(f.key, t)} style={field} testID={`canvas-layer-${f.key}-${at}`} />
          )}
        </View>
      ))}
      <Text style={muted}>Show only when (a formula, empty for always)</Text>
      <TextInput defaultValue={layer.visible ?? ''} autoCapitalize="none" autoCorrect={false} placeholder="bi(level) < 20" placeholderTextColor={colors.textMuted}
        onChangeText={(t) => onChange({ visible: t })} style={field} testID={`canvas-layer-visible-${at}`} />
      <Button title={open ? 'Fewer options' : 'Formulas and blend'} variant="outline" size="small" onPress={() => setOpen(!open)} testID={`canvas-layer-more-${at}`} />
      {open && (
        <>
          <Text style={muted}>Formulas for any property, one per line, like color: $if(bi(level) {'<'} 20, #EF4444, #34D399)$</Text>
          <TextInput accessibilityLabel="Formulas, one per line" defaultValue={formulasText(layer.f)} multiline autoCapitalize="none" autoCorrect={false} onChangeText={(t) => onChange({ f: parseFormulas(t) })}
            style={[field, styles.code]} testID={`canvas-layer-f-${at}`} />
          <Text style={muted}>Blend with what is under it</Text>
          <Choice f={{ key: 'blend', label: '', value: layer.blend, options: BLENDS }} onPick={(v) => onChange({ blend: v })} testID={`canvas-layer-blend-${at}`} />
        </>
      )}
      <TapPicker value={layer.tap} onChange={(tap) => onChange({ tap })} testID={`canvas-layer-tap-${at}`} />
      {layer.kind === 'image' && <Button title={layer.path ? 'Change picture' : 'Choose picture'} variant="outline" size="small" onPress={() => actions.pickImage(path)} testID={`canvas-layer-pick-${at}`} />}
      {layer.kind === 'group' && (
        <View style={styles.inside}>
          <Text style={muted}>Inside this group, back to front</Text>
          {layer.children.map((child, i) => (
            <LayerEditor key={`${at}-${i}-${child.kind}`} layer={child} path={[...path, i]} count={layer.children.length} selected={false} actions={actions} />
          ))}
          <View style={styles.row}>
            {INSIDE.map((k) => <Button key={k} title={`Add ${k}`} variant="outline" size="small" onPress={() => actions.add(k, path)} testID={`canvas-add-${k}-in-${at}`} />)}
          </View>
        </View>
      )}
      <View style={styles.row}>
        <Button title={layer.hidden ? 'Show' : 'Hide'} variant="outline" size="small" onPress={() => onChange({ hidden: !layer.hidden })} testID={`canvas-layer-hide-${at}`} />
        <Button title="Back" variant="outline" size="small" disabled={index === 0} onPress={() => actions.move(path, -1)} testID={`canvas-layer-back-${at}`} />
        <Button title="Front" variant="outline" size="small" disabled={index === count - 1} onPress={() => actions.move(path, 1)} testID={`canvas-layer-front-${at}`} />
        <Button title="Copy" variant="outline" size="small" onPress={() => actions.duplicate(path)} testID={`canvas-layer-copy-${at}`} />
        <Button title="Remove" variant="outline" size="small" onPress={() => actions.remove(path)} testID={`canvas-layer-remove-${at}`} />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm, gap: SPACING.xs },
  inside: { gap: SPACING.xs, paddingLeft: SPACING.sm },
  name: { ...TYPOGRAPHY.body },
  meta: { ...TYPOGRAPHY.meta },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  cell: { width: '23%' },
  input: { borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, ...TYPOGRAPHY.body },
  code: { fontFamily: 'monospace', minHeight: 60 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
});

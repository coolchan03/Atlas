/**
 * Step three of making a widget: the few changes most people want, without opening layers or formulas. Background, corners, the
 * color and size of the words, what a tap does, and saving it under a name. Each change is an ordinary edit, so Undo works.
 */
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { Button } from '../../components/Button';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { useTheme } from '../../theme';
import { useCanvasLibrary } from './canvasLibrary';
import { CORNERS, hasWords, SWATCHES, textColorOf, withBackground, withCorners, withTextColor, withTextScale } from './canvasQuick';
import { TapPicker } from './TapPicker';
import type { CanvasDesign } from './canvasDesign';

interface Props {
  design: CanvasDesign;
  onChange: (design: CanvasDesign) => void;
  onNote: (note: string) => void;
  /** Bumped when the design is replaced, so typed fields start again. */
  version: number;
}

const Swatches: React.FC<{ chosen: string | null; onPick: (c: string) => void; testID: string; extra?: React.ReactNode }> = ({ chosen, onPick, testID, extra }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      {extra}
      {SWATCHES.map((c) => {
        const on = chosen?.toUpperCase() === c;
        return (
          <TouchableOpacity key={c} onPress={() => onPick(c)} accessibilityRole="button" accessibilityLabel={`Color ${c}`} accessibilityState={{ selected: on }}
            style={[styles.swatch, on && styles.swatchOn, { backgroundColor: c, borderColor: on ? colors.primary : colors.border }]} testID={`${testID}-${c.slice(1)}`} />
        );
      })}
    </View>
  );
};

export const QuickSettings: React.FC<Props> = ({ design, onChange, onNote, version }) => {
  const { colors } = useTheme();
  const save = useCanvasLibrary((s) => s.save);
  const [name, setName] = useState('');
  const bg = design.background;
  const label = [styles.label, { color: colors.text }];
  const clear = bg.opacity === 0;
  const saveAs = (): void => {
    const problem = save(name, design);
    onNote(problem ?? `Saved as ${name.trim()}. Pick it for a widget below.`);
    if (!problem) setName('');
  };

  return (
    <View style={styles.box}>
      <Text style={label}>Background</Text>
      <Swatches chosen={clear || bg.gradient ? null : bg.color} onPick={(c) => onChange(withBackground(design, c))} testID="canvas-quick-bg"
        extra={(
          <TouchableOpacity onPress={() => onChange(withBackground(design, null))} accessibilityRole="button" accessibilityLabel="No background"
            accessibilityState={{ selected: clear }} testID="canvas-quick-bg-none"
            style={[styles.swatch, styles.none, clear && styles.swatchOn, { borderColor: clear ? colors.primary : colors.border }]}>
            <Icon name="slash" size={16} color={colors.textMuted} />
          </TouchableOpacity>
        )} />
      <Text style={label}>Corners</Text>
      <View style={styles.row}>
        {CORNERS.map((c) => (
          <Button key={c.label} title={c.label} size="small" variant={bg.radius === c.radius ? 'primary' : 'outline'}
            onPress={() => onChange(withCorners(design, c.radius))} testID={`canvas-quick-corners-${c.radius}`} />
        ))}
      </View>
      {hasWords(design) && (
        <>
          <Text style={label}>Words and icons</Text>
          <Swatches chosen={textColorOf(design)} onPick={(c) => onChange(withTextColor(design, c))} testID="canvas-quick-text" />
          <View style={styles.row}>
            <Button title="Smaller" size="small" variant="outline" onPress={() => onChange(withTextScale(design, 1 / 1.15))} testID="canvas-quick-smaller" />
            <Button title="Bigger" size="small" variant="outline" onPress={() => onChange(withTextScale(design, 1.15))} testID="canvas-quick-bigger" />
          </View>
        </>
      )}
      <Text style={label}>When you tap it</Text>
      <TapPicker key={`tap-${version}`} value={design.tap} onChange={(tap) => onChange({ ...design, tap })} testID="canvas-tap" />
      <Text style={label}>Save it</Text>
      <View style={styles.row}>
        <TextInput value={name} onChangeText={setName} placeholder="Name for this widget" placeholderTextColor={colors.textMuted}
          style={[styles.input, { color: colors.text, borderColor: colors.border }]} testID="canvas-save-name" />
        <Button title="Save" size="small" onPress={saveAs} disabled={!name.trim()} testID="canvas-save" />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  box: { gap: SPACING.sm },
  label: { ...TYPOGRAPHY.body },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: SPACING.sm },
  swatch: { width: 32, height: 32, borderRadius: 16, borderWidth: 1 },
  swatchOn: { borderWidth: 3 },
  none: { alignItems: 'center', justifyContent: 'center' },
  input: { ...TYPOGRAPHY.body, flex: 1, borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs },
});

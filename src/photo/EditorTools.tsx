/** The tool panels beside the photo editor's picture. Each control asks the drawing page to do one thing. */
import React, { useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { Button } from '../components/Button';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import type { RepaintSupport } from './repaint';

export type SelectTool = 'brush' | 'box' | 'erase';

const SELECT: Array<[SelectTool, string, string]> = [['brush', 'edit-2', 'Selection brush'], ['box', 'square', 'Box select'], ['erase', 'delete', 'Selection eraser']];
const SIZES: Array<[number, string]> = [[18, 'Small'], [40, 'Medium'], [80, 'Large']];
const STRENGTHS: Array<[number, string]> = [[0.55, 'A little'], [0.75, 'Some'], [0.95, 'A lot']];
const ADJUSTMENTS: Array<[string, string]> = [
  ['brighter', 'Brighter'], ['darker', 'Darker'], ['contrast', 'More contrast'], ['softer', 'Softer'], ['vivid', 'Vivid'], ['muted', 'Muted'],
  ['grayscale', 'Black and white'], ['sepia', 'Sepia'], ['warmer', 'Warmer'], ['cooler', 'Cooler'], ['blur', 'Blur'], ['sharpen', 'Sharpen'], ['invert', 'Negative'],
];

export const Chip: React.FC<{ label: string; on?: boolean; icon?: string; onPress: () => void; testID: string; disabled?: boolean }> = ({ label, on, icon, onPress, testID, disabled }) => {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled} testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!on, disabled: !!disabled }} style={[styles.chip, on && styles.chipOn, disabled && styles.chipOff]}>
      {!!icon && <Icon name={icon} size={14} color={on ? colors.background : colors.text} />}
      <Text style={on ? styles.chipTextOn : styles.chipText}>{label}</Text>
    </TouchableOpacity>
  );
};

export const Panel: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.panel}>
      <Text style={styles.title}>{title}</Text>
      {children}
    </View>
  );
};

export interface SelectProps { tool: SelectTool | null; size: number; onTool: (t: SelectTool) => void; onSize: (s: number) => void; run: (call: string) => void }

export const SelectPanel: React.FC<SelectProps> = ({ tool, size, onTool, onSize, run }) => {
  const styles = useThemedStyles(createStyles);
  return (
    <Panel title="Select a part">
      <View style={styles.chips}>
        {SELECT.map(([id, icon, label]) => <Chip key={id} label={label} icon={icon} on={tool === id} onPress={() => onTool(id)} testID={`edit-tool-${id}`} />)}
      </View>
      <View style={styles.chips}>
        {SIZES.map(([px, label]) => <Chip key={px} label={label} on={size === px} onPress={() => onSize(px)} testID={`edit-size-${px}`} />)}
      </View>
      <View style={styles.chips}>
        <Chip label="Select all" onPress={() => run('selectAll()')} testID="edit-select-all" />
        <Chip label="Invert selection" onPress={() => run('invert()')} testID="edit-select-invert" />
        <Chip label="Clear selection" onPress={() => run('clear()')} testID="edit-select-clear" />
      </View>
    </Panel>
  );
};

export interface RepaintProps {
  support: RepaintSupport; selected: boolean; busy: boolean; status: string;
  onRepaint: (words: string, strength: number) => void; onCancel: () => void; onChooseModel: () => void;
}

export const RepaintPanel: React.FC<RepaintProps> = ({ support, selected, busy, status, onRepaint, onCancel, onChooseModel }) => {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const [words, setWords] = useState('');
  const [strength, setStrength] = useState(0.75);
  if (support.kind === 'absent') return null;
  return (
    <Panel title="Change the selected part with AI">
      {support.kind === 'blocked' && <Text style={styles.hint} testID="edit-repaint-blocked">{support.reason}</Text>}
      {support.kind !== 'ready' && <Button title="Choose an image model" variant="outline" onPress={onChooseModel} testID="edit-choose-model" />}
      {support.kind === 'ready' && (
        <>
          <Text style={styles.hint}>Say what the selected part should look like, for example: a red brick wall. Only that part changes. Uses {support.modelName}.</Text>
          <TextInput value={words} onChangeText={setWords} placeholder="What should it look like?" placeholderTextColor={colors.textSecondary} style={styles.input} accessibilityLabel="What the selected part should look like" testID="edit-words" />
          <View style={styles.chips}>
            {STRENGTHS.map(([value, label]) => <Chip key={value} label={label} on={strength === value} onPress={() => setStrength(value)} testID={`edit-strength-${label}`} />)}
          </View>
          {busy
            ? <Button title="Cancel" variant="outline" onPress={onCancel} testID="edit-repaint-cancel" />
            : <Button title="Change the selected part" onPress={() => onRepaint(words.trim(), strength)} disabled={!selected || !words.trim()} testID="edit-repaint" />}
          {!selected && <Text style={styles.hint}>Paint over the part first.</Text>}
          {busy && <Text style={styles.hint} testID="edit-repaint-status">{status || 'Working on it. This can take a few minutes.'}</Text>}
        </>
      )}
    </Panel>
  );
};

export const ChangePanels: React.FC<{ run: (call: string) => void; selected: boolean }> = ({ run, selected }) => {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const [words, setWords] = useState('');
  return (
    <>
      <Panel title="Fix">
        <View style={styles.chips}>
          <Chip label="Remove selection" icon="x-square" onPress={() => run('remove()')} disabled={!selected} testID="edit-remove" />
          <Chip label="Crop to selection" icon="crop" onPress={() => run('crop()')} disabled={!selected} testID="edit-crop" />
          <Chip label="Rotate" icon="rotate-cw" onPress={() => run('rotate()')} testID="edit-rotate" />
          <Chip label="Flip" icon="repeat" onPress={() => run('flip()')} testID="edit-flip" />
        </View>
        <Text style={styles.hint}>Remove fills the spot from what is around it. It works best on small marks and plain backgrounds.</Text>
      </Panel>
      <Panel title={selected ? 'Adjust the selection' : 'Adjust the whole picture'}>
        <View style={styles.chips}>
          {ADJUSTMENTS.map(([id, label]) => <Chip key={id} label={label} onPress={() => run(`adjust('${id}')`)} testID={`edit-adjust-${id}`} />)}
        </View>
      </Panel>
      <Panel title="Words on the picture">
        <TextInput value={words} onChangeText={setWords} placeholder="Caption or label" placeholderTextColor={colors.textSecondary} style={styles.input} accessibilityLabel="Words to put on the picture" testID="edit-text" />
        <Button title={selected ? 'Add to the selection' : 'Add at the bottom'} variant="outline" onPress={() => { run(`text(${JSON.stringify(words.trim())})`); setWords(''); }} disabled={!words.trim()} testID="edit-add-text" />
      </Panel>
    </>
  );
};

const createStyles = (colors: ThemeColors, _shadows: ThemeShadows) => ({
  panel: { gap: SPACING.sm, padding: SPACING.md, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  title: { ...TYPOGRAPHY.label, color: colors.text },
  hint: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  chips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  chip: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, borderRadius: 16, borderWidth: 1, borderColor: colors.border },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipOff: { opacity: 0.4 },
  chipText: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  chipTextOn: { ...TYPOGRAPHY.bodySmall, color: colors.background },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm },
});

/**
 * The widget's own values (globals): switches, lists, text and numbers that formulas read with gv(name) and taps change with
 * toggle:, cycle: and set:. Each placed widget keeps its own copy, so a switch on one does not flip another.
 */
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '../../components/Button';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { useTheme } from '../../theme';
import type { Global } from './canvasTypes';

const KINDS: Global['kind'][] = ['switch', 'list', 'text', 'number'];

interface Props { globals: Global[]; onChange: (globals: Global[]) => void }

/** The list with one value changed; a list's options come typed as "a, b, c". */
export function editGlobal(globals: Global[], index: number, patch: Partial<Global> & { optionsText?: string }): Global[] {
  return globals.map((g, i) => {
    if (i !== index) return g;
    const { optionsText, ...rest } = patch;
    const options = optionsText !== undefined ? optionsText.split(',').map((o) => o.trim()).filter(Boolean) : g.options;
    return { ...g, ...rest, ...(options ? { options } : {}) };
  });
}

export const GlobalsEditor: React.FC<Props> = ({ globals, onChange }) => {
  const { colors } = useTheme();
  const [name, setName] = useState('');
  const field = [styles.input, { color: colors.text, borderColor: colors.border }];
  const muted = [styles.meta, { color: colors.textMuted }];
  const add = (): void => {
    const clean = name.trim();
    if (!clean) return;
    onChange([...globals, { name: clean, kind: 'switch', value: '0' }]);
    setName('');
  };
  return (
    <View style={styles.box}>
      <Text style={muted}>Read one with gv(name). A tap of toggle:name flips a switch, cycle:name steps through a list, set:name=value sets one.</Text>
      {globals.map((g, i) => (
        <View key={g.name} style={[styles.item, { borderColor: colors.border }]} testID={`canvas-global-${g.name}`}>
          <Text style={[styles.text, { color: colors.text }]}>{g.name}</Text>
          <View style={styles.row}>
            {KINDS.map((k) => <Button key={k} title={k} size="small" variant={g.kind === k ? 'primary' : 'outline'} onPress={() => onChange(editGlobal(globals, i, { kind: k }))} />)}
          </View>
          <TextInput defaultValue={g.value} autoCapitalize="none" placeholder="Starting value" placeholderTextColor={colors.textMuted}
            onChangeText={(t) => onChange(editGlobal(globals, i, { value: t }))} style={field} testID={`canvas-global-value-${g.name}`} />
          {g.kind === 'list' && (
            <TextInput defaultValue={(g.options ?? []).join(', ')} autoCapitalize="none" placeholder="Choices, separated by commas" placeholderTextColor={colors.textMuted}
              onChangeText={(t) => onChange(editGlobal(globals, i, { optionsText: t }))} style={field} testID={`canvas-global-options-${g.name}`} />
          )}
          <Button title="Remove" size="small" variant="outline" onPress={() => onChange(globals.filter((_, j) => j !== i))} />
        </View>
      ))}
      <View style={styles.row}>
        <TextInput value={name} onChangeText={setName} autoCapitalize="none" placeholder="New value name, like page" placeholderTextColor={colors.textMuted}
          style={[field, styles.grow]} testID="canvas-global-name" />
        <Button title="Add" size="small" onPress={add} testID="canvas-global-add" />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  box: { gap: SPACING.sm },
  item: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm, gap: SPACING.xs },
  text: { ...TYPOGRAPHY.body },
  meta: { ...TYPOGRAPHY.meta },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: SPACING.xs },
  grow: { flex: 1 },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs },
});

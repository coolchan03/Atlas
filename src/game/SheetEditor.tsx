import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { applySheetAction, type Sheet } from './sheet';

interface Props {
  sheet: Sheet;
  onChange: (sheet: Sheet) => void;
}

/** Sets a sheet's hit points and maximum, kept between 0 and the maximum. Pure. */
export function withHp(sheet: Sheet, hp: number, maxHp = sheet.maxHp): Sheet {
  const max = Math.min(999, Math.max(1, Math.trunc(maxHp)));
  return { ...sheet, maxHp: max, hp: Math.min(max, Math.max(0, Math.trunc(hp))) };
}

type ListKey = 'items' | 'allies' | 'notes';
const LISTS: Array<{ key: ListKey; label: string; add: string; remove?: string }> = [
  { key: 'items', label: 'Items', add: 'add_item', remove: 'remove_item' },
  { key: 'allies', label: 'Allies', add: 'add_ally', remove: 'remove_ally' },
  { key: 'notes', label: 'Notes', add: 'note' },
];

/** Edits one character sheet: name, hit points, items, allies and notes. Changes go through the same rules as the game tool. */
export const SheetEditor: React.FC<Props> = ({ sheet, onChange }) => {
  const { colors } = useTheme();
  const [drafts, setDrafts] = useState<Record<ListKey, string>>({ items: '', allies: '', notes: '' });
  const act = (args: Record<string, unknown>) => onChange(applySheetAction(sheet, args).sheet);
  const box = [styles.input, { color: colors.text, borderColor: colors.border }];

  return (
    <View style={styles.wrap} testID="sheet-editor">
      <TextInput value={sheet.character} onChangeText={(v) => onChange({ ...sheet, character: v.slice(0, 60) })} placeholder="Character name" placeholderTextColor={colors.textMuted} style={box} accessibilityLabel="Character name" />
      <View style={styles.hpRow}>
        <Text style={[styles.label, { color: colors.textSecondary }]}>Hit points</Text>
        {[-5, -1].map((d) => (
          <TouchableOpacity key={d} accessibilityRole="button" onPress={() => onChange(withHp(sheet, sheet.hp + d))} style={[styles.step, { borderColor: colors.border }]}>
            <Text style={{ color: colors.text }}>{String(d)}</Text>
          </TouchableOpacity>
        ))}
        <Text style={[styles.hp, { color: sheet.hp === 0 ? colors.error : colors.text }]} testID="sheet-hp">{`${sheet.hp} / ${sheet.maxHp}`}</Text>
        {[1, 5].map((d) => (
          <TouchableOpacity key={d} accessibilityRole="button" onPress={() => onChange(withHp(sheet, sheet.hp + d))} style={[styles.step, { borderColor: colors.border }]}>
            <Text style={{ color: colors.text }}>{`+${d}`}</Text>
          </TouchableOpacity>
        ))}
        <Text style={[styles.label, { color: colors.textSecondary }]}>Max</Text>
        <TextInput
          value={String(sheet.maxHp)}
          onChangeText={(v) => { const n = Number(v); if (Number.isFinite(n) && n > 0) onChange(withHp(sheet, sheet.hp, n)); }}
          keyboardType="number-pad"
          style={[box, styles.max]}
          accessibilityLabel="Maximum hit points"
        />
      </View>
      {LISTS.map(({ key, label, add, remove }) => (
        <View key={key} style={styles.list}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>{label}</Text>
          {sheet[key].map((entry) => (
            <View key={entry} style={styles.entry}>
              <Text style={[styles.entryText, { color: colors.text }]}>{entry}</Text>
              {remove ? (
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Remove ${entry}`} onPress={() => act({ action: remove, value: entry })}>
                  <Text style={{ color: colors.error }}>Remove</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Remove note ${entry}`} onPress={() => onChange({ ...sheet, notes: sheet.notes.filter((n) => n !== entry) })}>
                  <Text style={{ color: colors.error }}>Remove</Text>
                </TouchableOpacity>
              )}
            </View>
          ))}
          <TextInput
            value={drafts[key]}
            onChangeText={(v) => setDrafts((d) => ({ ...d, [key]: v }))}
            onSubmitEditing={() => { act({ action: add, value: drafts[key] }); setDrafts((d) => ({ ...d, [key]: '' })); }}
            placeholder={`Add to ${label.toLowerCase()}, then press enter`}
            placeholderTextColor={colors.textMuted}
            style={box}
            accessibilityLabel={`Add to ${label}`}
            testID={`sheet-add-${key}`}
          />
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: SPACING.md },
  input: { borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, ...TYPOGRAPHY.body },
  hpRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, flexWrap: 'wrap' },
  label: { ...TYPOGRAPHY.meta },
  step: { borderWidth: 1, borderRadius: 4, paddingHorizontal: SPACING.sm, paddingVertical: 2 },
  hp: { ...TYPOGRAPHY.h3, minWidth: 64, textAlign: 'center' },
  max: { minWidth: 56 },
  list: { gap: SPACING.xs },
  entry: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm },
  entryText: { ...TYPOGRAPHY.body, flex: 1 },
});

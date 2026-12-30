/** Paste rows from a spreadsheet to add many records of one kind at once. */
import React, { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { Button } from '../components/Button';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { importRecords, type Imported } from './recordsImport';
import { kindDef, type BusinessRecord, type RecordKind } from './register';

const said = ({ added, skipped, problem }: Imported) =>
  `Added ${added}.${skipped ? ` ${skipped} already listed.` : ''}${problem ? ` Left out, ${problem}` : ''}`;

export const RecordsImport: React.FC<{ kind: RecordKind; list: BusinessRecord[]; onAdd: (result: Imported, said: string) => void }> = ({ kind, list, onAdd }) => {
  const styles = useThemedStyles(createStyles);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const def = kindDef(kind);
  const order = ['name', 'date', ...def.fields.map((f) => f.key)].join(', ');
  const add = () => {
    const result = importRecords(list, kind, text);
    onAdd(result, said(result));
    setText('');
  };
  return (
    <View style={styles.box}>
      <Button title={open ? 'Close the paste box' : 'Add many from a spreadsheet'} size="small" variant="ghost" onPress={() => setOpen((v) => !v)} testID="record-import-open" />
      {open ? (
        <>
          <TextInput value={text} onChangeText={setText} multiline placeholder={`Paste rows, one per line: ${order}`} placeholderTextColor={styles.meta.color}
            accessibilityLabel="Rows to add" style={styles.input} testID="record-import-text" />
          <Text style={styles.meta}>A first row of column names, such as the one this app exports, is read as headings.</Text>
          <Button title="Add them" size="small" onPress={add} disabled={!text.trim()} testID="record-import-add" />
        </>
      ) : null}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  box: { gap: SPACING.sm },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm, minHeight: 96, textAlignVertical: 'top' as const },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
});

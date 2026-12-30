/** Pick a template, fill its boxes, then copy the result or save it as a file. */
import React, { useState } from 'react';
import { Clipboard, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Button } from '../components/Button';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { saveMarkdown, safeFileName } from '../study/exportFiles';
import { FILL_TEMPLATES, boxesOf, fill, type FillTemplate } from './templateLibrary';
import { useBusinessDrafts } from './draftStore';

const Filled: React.FC<{ template: FillTemplate; onBack: () => void }> = ({ template, onBack }) => {
  const styles = useThemedStyles(createStyles);
  // Kept while away, so a half-filled book plan is still there tomorrow.
  const values = useBusinessDrafts((s) => s.boxes[template.id]) ?? {};
  const [said, setSaid] = useState('');
  const text = fill(template.body, values);
  const save = () => {
    saveMarkdown(safeFileName(template.title, 'md'), text)
      .then((where) => setSaid(where ? `Saved to ${where}.` : 'Not saved.'))
      .catch((e: Error) => setSaid(`Could not save the file: ${e.message}`));
  };
  return (
    <View style={styles.box} testID="template-filled">
      <Button title="All templates" size="small" variant="ghost" onPress={onBack} testID="template-back" />
      <Text style={styles.name}>{template.title}</Text>
      {boxesOf(template.body).map((box) => (
        <TextInput key={box} value={values[box] ?? ''} onChangeText={(v) => useBusinessDrafts.getState().setBox(template.id, box, v)} placeholder={box} placeholderTextColor={styles.meta.color} accessibilityLabel={box} multiline style={styles.input} testID={`template-box-${box}`} />
      ))}
      <View style={styles.row}>
        <Button title="Copy" size="small" onPress={() => { Clipboard.setString(text); setSaid('Copied.'); }} testID="template-copy" />
        <Button title="Save as a file" size="small" variant="outline" onPress={save} testID="template-save" />
        <Button title="Empty the boxes" size="small" variant="ghost" onPress={() => useBusinessDrafts.getState().clearBoxes(template.id)} testID="template-clear" />
      </View>
      {said ? <Text style={styles.meta}>{said}</Text> : null}
      <Text style={styles.preview} selectable testID="template-preview">{text}</Text>
    </View>
  );
};

export const TemplateLibraryTab: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const [picked, setPicked] = useState<FillTemplate | null>(null);
  const [query, setQuery] = useState('');
  if (picked) return <Filled template={picked} onBack={() => setPicked(null)} />;
  const q = query.trim().toLowerCase();
  const shown = FILL_TEMPLATES.filter((t) => !q || `${t.group} ${t.title}`.toLowerCase().includes(q));
  return (
    <View style={styles.box} testID="template-library">
      <TextInput value={query} onChangeText={setQuery} placeholder={`Search ${FILL_TEMPLATES.length} templates`} placeholderTextColor={styles.meta.color} accessibilityLabel="Search templates" style={styles.input} testID="template-search" />
      {[...new Set(shown.map((t) => t.group))].map((group) => (
        <View key={group} style={styles.box}>
          <Text style={styles.meta}>{group}</Text>
          <View style={styles.row}>
            {shown.filter((t) => t.group === group).map((t) => (
              <TouchableOpacity key={t.id} onPress={() => setPicked(t)} accessibilityRole="button" style={styles.card} testID={`template-${t.id}`}>
                <Text style={styles.name}>{t.title}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  box: { gap: SPACING.sm },
  row: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  card: { flexGrow: 1, flexBasis: 200, padding: SPACING.md, borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.surface },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm },
  name: { ...TYPOGRAPHY.body, color: colors.text },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  preview: { ...TYPOGRAPHY.bodySmall, color: colors.text, padding: SPACING.md, borderWidth: 1, borderColor: colors.border, borderRadius: 8 },
});

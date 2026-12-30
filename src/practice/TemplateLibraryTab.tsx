/** Pick a template, fill its boxes, then copy the result or save it as a file. */
import React, { useState } from 'react';
import { Clipboard, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Button } from '../components/Button';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { saveMarkdown, safeFileName } from '../study/exportFiles';
import { FILL_TEMPLATES, asBoxes, boxesOf, fill, type FillTemplate } from './templateLibrary';
import { saveRecord, type BusinessRecord } from './register';
import { usePractice } from './practiceStore';
import { pickTextFile } from '../utils/pickTextFile';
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

const MAX_TEMPLATE = 8000;

/** The person's own templates are kept with the business records, so they are backed up and merged with them. */
const ownTemplates = (records: BusinessRecord[]): FillTemplate[] => records
  .filter((r) => r.kind === 'template' && r.fields.body)
  .map((r) => ({ id: r.id, group: 'Yours', title: r.title, body: asBoxes(r.fields.body) }));

export const TemplateLibraryTab: React.FC<{ projectId?: string }> = ({ projectId }) => {
  const styles = useThemedStyles(createStyles);
  const [picked, setPicked] = useState<FillTemplate | null>(null);
  const [query, setQuery] = useState('');
  const [said, setSaid] = useState('');
  const records = usePractice((s) => s.getWorkspace(projectId).records) ?? [];
  const upload = () => {
    pickTextFile().then((file) => {
      if (!file) return;
      if (/\u0000/.test(file.text)) throw new Error('That is not a text file. Save it as .txt or .md first.');
      // A saved field holds this much; a longer file would be cut off without saying.
      if (file.text.length > MAX_TEMPLATE) throw new Error('That template is over 8,000 characters. Split it into parts.');
      const title = file.name.replace(/\.[^.]+$/, '');
      usePractice.getState().setRecords(saveRecord(records, { kind: 'template', title, status: 'Draft', due: '', fields: { body: file.text } }), projectId);
      setSaid(`Added "${title}". Parts written as {{Name}} or [Name] become boxes.`);
    }).catch((e: Error) => setSaid(e.message));
  };
  if (picked) return <Filled template={picked} onBack={() => setPicked(null)} />;
  const q = query.trim().toLowerCase();
  const shown = [...ownTemplates(records), ...FILL_TEMPLATES].filter((t) => !q || `${t.group} ${t.title}`.toLowerCase().includes(q));
  return (
    <View style={styles.box} testID="template-library">
      <TextInput value={query} onChangeText={setQuery} placeholder={`Search ${FILL_TEMPLATES.length} templates`} placeholderTextColor={styles.meta.color} accessibilityLabel="Search templates" style={styles.input} testID="template-search" />
      <Button title="Upload your own template" size="small" variant="outline" onPress={upload} testID="template-upload" />
      {said ? <Text style={styles.meta} testID="template-said">{said}</Text> : null}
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

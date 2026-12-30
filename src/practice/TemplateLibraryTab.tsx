/** Pick a template, fill its boxes, then copy the result or save it as a file. */
import React, { useState } from 'react';
import { Clipboard, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Button } from '../components/Button';
import { businessProfileFor } from '../leads/runLeadSearch';
import { dayText } from './clients';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { saveMarkdown, safeFileName } from '../study/exportFiles';
import { FILL_TEMPLATES, asBoxes, boxesOf, fill, type FillTemplate } from './templateLibrary';
import { saveRecord, type BusinessRecord } from './register';
import { usePractice } from './practiceStore';
import { pickTextFile } from '../utils/pickTextFile';
import { useBusinessDrafts } from './draftStore';

interface FilledProps { template: FillTemplate; projectId?: string; onBack: () => void }

/** What can be filled in without asking: today, this month and the business name. */
function knownValues(boxes: string[], projectId?: string): Record<string, string> {
  const business = businessProfileFor(projectId)?.businessName || usePractice.getState().getWorkspace(projectId).business;
  const now = new Date();
  const known: Record<string, string> = {
    Date: dayText(now.getTime()), Month: now.toLocaleString('en-US', { month: 'long', year: 'numeric' }),
    ...(business ? { 'Your business': business, 'Business name': business } : {}),
  };
  return Object.fromEntries(boxes.filter((b) => known[b]).map((b) => [b, known[b]]));
}

const Filled: React.FC<FilledProps> = ({ template, projectId, onBack }) => {
  const styles = useThemedStyles(createStyles);
  const navigation = useNavigation<any>();
  // Kept while away, so a half-filled book plan is still there tomorrow.
  const values = useBusinessDrafts((s) => s.boxes[template.id]) ?? {};
  const starred = useBusinessDrafts((s) => s.starred.includes(template.id));
  const [said, setSaid] = useState('');
  const boxes = boxesOf(template.body);
  const text = fill(template.body, values);
  const save = () => {
    saveMarkdown(safeFileName(template.title, 'md'), text)
      .then((where) => setSaid(where ? `Saved to ${where}.` : 'Not saved.'))
      .catch((e: Error) => setSaid(`Could not save the file: ${e.message}`));
  };
  const fillKnown = () => {
    const known = knownValues(boxes.filter((b) => !values[b]?.trim()), projectId);
    useBusinessDrafts.getState().setValues(template.id, known);
    const count = Object.keys(known).length;
    setSaid(count ? `Filled ${count} ${count === 1 ? 'box' : 'boxes'}.` : 'Nothing to fill from what Atlantis knows.');
  };
  const finish = () => navigation.navigate('Chat', {
    projectId,
    starter: `Finish this template and keep its layout. Fill a [bracketed] blank only from what I tell you here; otherwise leave it.\n\n${text}\n\nWhat I can tell you: `,
  });
  const remove = () => {
    const records = usePractice.getState().getWorkspace(projectId).records ?? [];
    usePractice.getState().setRecords(records.filter((r) => r.id !== template.id), projectId);
    onBack();
  };
  return (
    <View style={styles.box} testID="template-filled">
      <View style={styles.row}>
        <Button title="All templates" size="small" variant="ghost" onPress={onBack} testID="template-back" />
        <Button title={starred ? 'Remove star' : 'Star'} size="small" variant="ghost" onPress={() => useBusinessDrafts.getState().toggleStar(template.id)} testID="template-star" />
        {template.group === 'Yours' ? <Button title="Delete my template" size="small" variant="ghost" onPress={remove} testID="template-delete" /> : null}
      </View>
      <Text style={styles.name}>{template.title}</Text>
      {boxes.map((box) => (
        <TextInput key={box} value={values[box] ?? ''} onChangeText={(v) => useBusinessDrafts.getState().setBox(template.id, box, v)} placeholder={box} placeholderTextColor={styles.meta.color} accessibilityLabel={box} multiline style={styles.input} testID={`template-box-${box}`} />
      ))}
      <View style={styles.row}>
        <Button title="Copy" size="small" onPress={() => { Clipboard.setString(text); setSaid('Copied.'); }} testID="template-copy" />
        <Button title="Fill what is known" size="small" variant="outline" onPress={fillKnown} testID="template-known" />
        <Button title="Finish with the model" size="small" variant="outline" onPress={finish} testID="template-finish" />
        <Button title="Save as a file" size="small" variant="outline" onPress={save} testID="template-save" />
        <Button title="Empty the boxes" size="small" variant="ghost" onPress={() => useBusinessDrafts.getState().clearBoxes(template.id)} testID="template-clear" />
      </View>
      {said ? <Text style={styles.meta} testID="template-message">{said}</Text> : null}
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
  const starred = useBusinessDrafts((s) => s.starred);
  if (picked) return <Filled template={picked} projectId={projectId} onBack={() => setPicked(null)} />;
  const q = query.trim().toLowerCase();
  const all = [...ownTemplates(records), ...FILL_TEMPLATES];
  const found = all.filter((t) => !q || `${t.group} ${t.title}`.toLowerCase().includes(q));
  const shown = [...found.filter((t) => starred.includes(t.id)).map((t) => ({ ...t, group: 'Starred' })), ...found.filter((t) => !starred.includes(t.id))];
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
              <TouchableOpacity key={t.id} onPress={() => setPicked(all.find((x) => x.id === t.id) ?? t)} accessibilityRole="button" style={styles.card} testID={`template-${t.id}`}>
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

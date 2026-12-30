/**
 * Fill in a PDF form by hand: choose the PDF, type or tick each field, and save a filled copy in Atlas's Forms folder. The
 * chosen file is never changed. Signature fields are listed but left for the person to sign in their PDF app.
 */
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import RNFS from 'react-native-fs';
import { Button } from '../components/Button';
import { ScreenHeader } from '../components/ScreenHeader';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useTheme } from '../theme';
import { openFile, workspaceDir } from '../atlasTools/deviceTools';
import { fillFields, flattenForm, listFields, loadPdf, type FieldInfo, type FieldValue } from './pdfForm';

/** Lets the person pick a PDF and keeps a copy Atlas can read. Null when they cancel. */
async function pickPdf(): Promise<{ path: string; name: string } | null> {
  const picker = require('@react-native-documents/picker') as typeof import('@react-native-documents/picker');
  try {
    const [picked] = await picker.pick({ type: [picker.types.pdf] });
    const name = (picked.name ?? 'form.pdf').replace(/[^\w.-]+/g, '_');
    const [copy] = await picker.keepLocalCopy({ files: [{ uri: picked.uri, fileName: `form-${Date.now()}-${name}` }], destination: 'cachesDirectory' });
    if (copy.status !== 'success') throw new Error(copy.copyError ?? 'The PDF could not be copied.');
    return { path: decodeURIComponent(copy.localUri.replace(/^file:\/\//, '')), name };
  } catch (e) {
    if (picker.isErrorWithCode(e) && e.code === picker.errorCodes.OPERATION_CANCELED) return null;
    throw e;
  }
}

/** The values the person changed, ready to fill: only fields that can be filled. */
export function changedValues(fields: FieldInfo[], values: Record<string, FieldValue>): Record<string, FieldValue> {
  const out: Record<string, FieldValue> = {};
  for (const f of fields) {
    if (f.readOnly || f.kind === 'signature' || f.kind === 'button' || !(f.name in values)) continue;
    out[f.name] = values[f.name];
  }
  return out;
}

const FieldRow: React.FC<{ field: FieldInfo; value: FieldValue | undefined; onChange: (v: FieldValue) => void; index: number }> = ({ field, value, onChange, index }) => {
  const { colors } = useTheme();
  const label = <Text style={[styles.label, { color: colors.text }]}>{field.name}{field.required ? ' (required)' : ''}</Text>;
  if (field.kind === 'signature') return <View>{label}<Text style={[styles.meta, { color: colors.textMuted }]}>Sign this yourself in your PDF app after saving.</Text></View>;
  if (field.readOnly || field.kind === 'button') return <View>{label}<Text style={[styles.meta, { color: colors.textMuted }]}>{field.value || 'Cannot be filled here'}</Text></View>;
  if (field.kind === 'checkbox') {
    const on = value === undefined ? field.value === 'yes' : value === true;
    return <View style={styles.switchRow}>{label}<Switch accessibilityLabel={field.name} value={on} onValueChange={onChange} testID={`pdf-field-${index}`} /></View>;
  }
  if (field.options) {
    const current = value === undefined ? field.value : String(value);
    return (
      <View>
        {label}
        <View style={styles.row}>
          {field.options.map((o) => <Button key={o} title={o} size="small" variant={current === o ? 'primary' : 'outline'} onPress={() => onChange(o)} testID={`pdf-field-${index}-${o}`} />)}
        </View>
      </View>
    );
  }
  return (
    <View>
      {label}
      <TextInput accessibilityLabel={field.name} defaultValue={field.value} multiline={field.multiline} maxLength={field.maxLength} onChangeText={onChange}
        style={[styles.input, { color: colors.text, borderColor: colors.border }]} testID={`pdf-field-${index}`} />
    </View>
  );
};

export const PdfFormScreen: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const { colors } = useTheme();
  const navigation = useNavigation();
  const [file, setFile] = useState<{ path: string; name: string; base64: string } | null>(null);
  const [fields, setFields] = useState<FieldInfo[]>([]);
  const [values, setValues] = useState<Record<string, FieldValue>>({});
  const [flatten, setFlatten] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const choose = async (): Promise<void> => {
    setNote(null); setSaved(null);
    try {
      const picked = await pickPdf();
      if (!picked) return;
      const base64 = await RNFS.readFile(picked.path, 'base64');
      const list = listFields(await loadPdf(base64));
      setFile({ ...picked, base64 }); setFields(list); setValues({});
      if (!list.length) setNote('This PDF has no fields to fill. Forms printed as plain pages cannot be filled here.');
    } catch (e) {
      setNote(`That PDF could not be read: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const save = async (): Promise<void> => {
    if (!file) return;
    try {
      const doc = await loadPdf(file.base64);
      const result = fillFields(doc, changedValues(fields, values));
      if (flatten) flattenForm(doc);
      const dir = `${await workspaceDir()}/Forms`;
      await RNFS.mkdir(dir);
      const out = `${dir}/${file.name.replace(/\.pdf$/i, '')}-filled.pdf`;
      await RNFS.writeFile(out, await doc.saveAsBase64(), 'base64');
      setSaved(out);
      setNote(`Saved ${result.filled.length} field${result.filled.length === 1 ? '' : 's'}.${result.skipped.length ? ` Not filled: ${result.skipped.map((s) => `${s.name} (${s.reason})`).join('; ')}` : ''}`);
    } catch (e) {
      setNote(`The filled copy could not be saved: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const muted = [styles.meta, { color: colors.textMuted }];
  return (
    <SafeAreaView style={styles.fill} edges={embedded ? [] : ['top']}>
      {!embedded && <ScreenHeader title="PDF forms" onBack={() => navigation.goBack()} />}
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={muted}>Choose a PDF form, fill it in, and Atlantis saves a filled copy in the Forms folder. Your original stays as it is. You can also ask Atlantis in a chat to fill a form for you.</Text>
        <Button title={file ? 'Choose another PDF' : 'Choose a PDF'} onPress={() => { void choose(); }} testID="pdf-choose" />
        {file && <Text style={[styles.label, { color: colors.text }]}>{file.name}</Text>}
        {fields.map((f, i) => <FieldRow key={f.name} field={f} index={i} value={values[f.name]} onChange={(v) => setValues((s) => ({ ...s, [f.name]: v }))} />)}
        {fields.length > 0 && (
          <>
            <View style={styles.switchRow}>
              <Text style={[styles.label, { color: colors.text }]}>Make the copy no longer editable</Text>
              <Switch accessibilityLabel="Make the copy no longer editable" value={flatten} onValueChange={setFlatten} testID="pdf-flatten" />
            </View>
            <Button title="Save filled copy" onPress={() => { void save(); }} testID="pdf-save" />
          </>
        )}
        {note && <Text style={muted} testID="pdf-note">{note}</Text>}
        {saved && <Button title="Open filled copy" variant="outline" onPress={() => { openFile(saved).catch((e) => setNote(String(e))); }} testID="pdf-open" />}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md },
  label: { ...TYPOGRAPHY.body, flex: 1 },
  meta: { ...TYPOGRAPHY.meta },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  input: { borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, ...TYPOGRAPHY.body },
});

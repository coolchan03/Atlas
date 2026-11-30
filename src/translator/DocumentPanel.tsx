import React from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { useArtifacts } from '../artifacts/store';
import { toHtml } from '../office/document';
import { docxName, writeDocx } from '../services/docxExport';
import { safeFileName, saveExistingFile, saveToPhone } from '../study/exportFiles';
import RNFS from 'react-native-fs';
import { finishJob, runJob, startJob, type Progress } from './docService';
import { languageFor, TRANSLATOR_LANGUAGES, type TranslatorLanguage } from './languages';
import { useTranslator } from './store';
import { translateText } from './translateService';

const MIME_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const byName = (name: string): TranslatorLanguage => TRANSLATOR_LANGUAGES.find((l) => l.name === name) ?? languageFor(name);
const translateByName = (t: string, from: string | null, to: string): Promise<string> => translateText(t, from ? byName(from) : null, byName(to));
const fail = (title: string) => (e: unknown): void => Alert.alert(title, String((e as Error)?.message ?? e));

/** Document mode: translate a whole document (from My items, or pasted text) a piece at a time, keeping headings and lists, then save it as Word or HTML. */
export function DocumentPanel(): React.ReactElement {
  const { colors } = useTheme();
  const { from, to } = useTranslator();
  const docs = useArtifacts((s) => s.artifacts).filter((a) => a.kind === 'document' && !a.disabled).slice(0, 8);
  const [pasted, setPasted] = React.useState('');
  const [working, setWorking] = React.useState<Progress | null>(null);
  const [result, setResult] = React.useState<{ documentId: string; title: string; text: string; note: string } | null>(null);
  const stop = React.useRef(false);
  React.useEffect(() => () => { stop.current = true; }, []); // leaving the screen stops the job (what is done stays saved and it can be run again)
  const text = { color: colors.text, ...TYPOGRAPHY.body };
  const meta = { color: colors.textMuted, ...TYPOGRAPHY.meta };
  const target = languageFor(to).name;

  const translate = (source: { documentId?: string; text?: string; title?: string }): void => {
    stop.current = false; setResult(null); setWorking({ done: 0, total: 0, finished: false });
    try {
      const job = startJob({ ...source, from: from ? languageFor(from).name : null, to: target });
      runJob(job.id, translateByName, { onProgress: setWorking, cancelled: () => stop.current })
        .then((p) => {
          const done = finishJob(job.id);
          const art = useArtifacts.getState().get(done.documentId)!;
          setResult({ documentId: done.documentId, title: art.title, text: (JSON.parse(art.data) as { text: string }).text, note: p.finished ? (done.copied ? `${done.copied} code or table lines were copied as they are.` : '') : 'Stopped early. The pieces not done are marked [not translated yet].' });
        })
        .catch(fail('The translation stopped'))
        .finally(() => setWorking(null));
    } catch (e) { setWorking(null); fail('Cannot translate this')(e); }
  };

  const saveWord = (): void => { if (result) { writeDocx(result.title, result.text).then((p) => saveExistingFile(p, docxName(result.title), MIME_DOCX)).catch(fail('Could not save')); } };
  const saveHtml = (): void => { if (result) saveToPhone(safeFileName(result.title, 'html'), 'text/html', (path) => RNFS.writeFile(path, toHtml(result.text, result.title), 'utf8')).catch(fail('Could not save')); };

  return (
    <View style={styles.box} testID="translator-document">
      <Text style={meta}>Translate a whole document into {target}, on this phone. Headings and lists stay as they are; code and tables are copied. It works a piece at a time, so a long document takes a while, and you can stop it.</Text>
      {docs.map((d) => <Button key={d.id} title={d.title} variant="outline" size="small" disabled={!!working} onPress={() => translate({ documentId: d.id })} testID={`doc-pick-${d.id}`} />)}
      {docs.length === 0 && <Text style={meta} testID="doc-none">No documents in My items yet. Paste text below.</Text>}
      <TextInput style={[styles.input, { color: colors.text, borderColor: colors.border }]} value={pasted} onChangeText={setPasted} multiline placeholder="Or paste text here" placeholderTextColor={colors.textMuted} testID="doc-paste" />
      <Button title="Translate the pasted text" disabled={!pasted.trim() || !!working} onPress={() => translate({ text: pasted, title: 'Pasted text' })} testID="doc-run-pasted" />
      {working && (
        <View style={styles.gap} testID="doc-working">
          <ActivityIndicator color={colors.primary} />
          <Text style={meta} testID="doc-progress">{working.total ? `${working.done} of ${working.total} pieces` : 'Starting'}</Text>
          <Button title="Stop" variant="outline" size="small" onPress={() => { stop.current = true; }} testID="doc-stop" />
        </View>
      )}
      {result && (
        <View style={styles.gap} testID="doc-result">
          <Text style={text}>Saved in My items as "{result.title}".</Text>
          {!!result.note && <Text style={meta} testID="doc-note">{result.note}</Text>}
          <Text style={meta} numberOfLines={6}>{result.text}</Text>
          <View style={styles.row}>
            <Button title="Save as Word" size="small" variant="outline" onPress={saveWord} testID="doc-word" />
            <Button title="Save as web page (HTML)" size="small" variant="outline" onPress={saveHtml} testID="doc-html" />
          </View>
          <Text style={meta}>A PDF can be made by opening the web page and printing it to PDF.</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { padding: SPACING.lg, gap: SPACING.md },
  gap: { gap: SPACING.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  input: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm, minHeight: 80, ...TYPOGRAPHY.body },
});

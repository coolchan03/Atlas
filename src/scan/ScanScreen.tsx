import React, { useState } from 'react';
import { ActivityIndicator, Alert, Image, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ScreenHeader } from '../components/ScreenHeader';
import { audioSessionManager } from '../services/audioSessionManager';
import { makeSearchablePdf, readPageText } from './service';

interface Page { id: number; uri: string; mime?: string; text: string; state: 'new' | 'reading' | 'read' | 'failed' }
const fail = (title: string) => (e: unknown): void => Alert.alert(title, String((e as Error)?.message ?? e));
const OPTIONS = { mediaType: 'photo' as const, quality: 0.8 as const, maxWidth: 2000, maxHeight: 2000 };

/** Photograph or choose pages; the AI reads them on this phone; you fix the text; Atlas makes a PDF with the photos and a searchable text layer. */
export const ScanScreen: React.FC = () => {
  const { colors } = useTheme();
  const [pages, setPages] = useState<Page[]>([]);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState<string[]>([]);
  const [done, setDone] = useState('');
  const next = React.useRef(1);
  const text = { color: colors.text, ...TYPOGRAPHY.body };
  const meta = { color: colors.textMuted, ...TYPOGRAPHY.meta };
  const patch = (id: number, p: Partial<Page>): void => setPages((all) => all.map((x) => (x.id === id ? { ...x, ...p } : x)));

  const pick = async (source: 'camera' | 'library'): Promise<void> => {
    try {
      await audioSessionManager.deactivate();
      const r = source === 'camera' ? await launchCamera(OPTIONS) : await launchImageLibrary({ ...OPTIONS, selectionLimit: 10 });
      if (r.errorCode) { fail('Cannot open the picture')(r.errorMessage ?? r.errorCode); return; }
      setPages((all) => [...all, ...(r.assets ?? []).filter((a) => a.uri).map((a) => ({ id: next.current++, uri: a.uri as string, mime: a.type, text: '', state: 'new' as const }))].slice(0, 30));
    } catch (e) { fail('Cannot open the picture')(e); } finally { audioSessionManager.ensurePlayback().catch(() => undefined); }
  };
  const read = async (p: Page): Promise<void> => {
    patch(p.id, { state: 'reading' });
    try { patch(p.id, { text: await readPageText(p.uri, p.mime), state: 'read' }); } catch (e) { patch(p.id, { state: 'failed' }); fail('Could not read the page')(e); }
  };
  const readAll = async (): Promise<void> => { setBusy(true); for (const p of pages.filter((x) => x.state === 'new' || x.state === 'failed')) await read(p); setBusy(false); };
  const move = (i: number, by: number): void => setPages((all) => { const j = i + by; if (j < 0 || j >= all.length) return all; const n = all.slice(); [n[i], n[j]] = [n[j], n[i]]; return n; });
  const make = (): void => {
    setBusy(true); setDone(''); setNotes([]);
    makeSearchablePdf(title, pages).then((r) => { setNotes(r.notes); setDone(r.saved ? `Saved as ${r.saved}.` : 'Not saved (you closed the picker).'); }).catch(fail('Could not make the PDF')).finally(() => setBusy(false));
  };

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Scan to PDF" />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={meta}>Take or choose photos of pages. The AI reads the text on this phone (a model with a vision file is needed), you can correct it, and the PDF keeps your photos with the text hidden behind them so it can be searched. The photos are used as they are: Atlas does not straighten or clean them, so hold the phone upright with good light. Only Latin text goes in the searchable layer.</Text>
        <View style={styles.row}>
          <Button title="Take a photo" variant="outline" size="small" onPress={() => { void pick('camera'); }} testID="scan-camera" />
          <Button title="Choose pictures" variant="outline" size="small" onPress={() => { void pick('library'); }} testID="scan-library" />
        </View>
        {pages.map((p, i) => (
          <Card key={p.id} title={`Page ${i + 1}`} testID={`scan-page-${i + 1}`}>
            <Image source={{ uri: p.uri }} style={styles.thumb} resizeMode="contain" accessibilityLabel={`Page ${i + 1}`} />
            <TextInput style={[styles.input, { color: colors.text, borderColor: colors.border }]} value={p.text} onChangeText={(v) => patch(p.id, { text: v })} multiline placeholder={p.state === 'reading' ? 'Reading...' : 'The text on this page (read it, or type it)'} placeholderTextColor={colors.textMuted} testID={`scan-text-${i + 1}`} />
            <View style={styles.row}>
              <Button title={p.state === 'reading' ? 'Reading...' : 'Read the text'} size="small" variant="outline" disabled={p.state === 'reading' || busy} onPress={() => { void read(p); }} testID={`scan-read-${i + 1}`} />
              <Button title="Up" size="small" variant="ghost" onPress={() => move(i, -1)} testID={`scan-up-${i + 1}`} />
              <Button title="Remove" size="small" variant="ghost" onPress={() => setPages((all) => all.filter((x) => x.id !== p.id))} testID={`scan-remove-${i + 1}`} />
            </View>
          </Card>
        ))}
        {pages.length > 1 && <Button title="Read all pages" variant="outline" disabled={busy} onPress={() => { void readAll(); }} testID="scan-read-all" />}
        {pages.length > 0 && (
          <>
            <TextInput style={[styles.input, { color: colors.text, borderColor: colors.border }]} value={title} onChangeText={setTitle} placeholder="Name of the PDF" placeholderTextColor={colors.textMuted} testID="scan-title" />
            <Button title="Make the PDF" disabled={busy} onPress={make} testID="scan-make" />
          </>
        )}
        {busy && <ActivityIndicator color={colors.primary} />}
        {!!done && <Text style={text} testID="scan-done">{done}</Text>}
        {notes.map((n) => <Text key={n} style={meta} testID="scan-note">{n}</Text>)}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 60 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, alignItems: 'center' },
  thumb: { width: '100%', height: 160 },
  input: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm, minHeight: 48, textAlignVertical: 'top', ...TYPOGRAPHY.body },
});

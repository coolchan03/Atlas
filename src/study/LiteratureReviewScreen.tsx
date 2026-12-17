/**
 * Literature review: keep the papers for one review, see what is still missing from each, and share the comparison table and
 * the APA reference list. Only what the person typed in from the papers is used, so no source is invented.
 */
import React, { useState } from 'react';
import { Alert, ScrollView, Share, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { Button } from '../components/Button';
import { useWideLayout } from '../hooks/useWideLayout';
import { gaps, matrixMarkdown, referenceListApa, type Paper } from './literature';
import { apaReference } from './citations';
import { cleanPaper, useLiteratureReviews, type PaperField } from './literatureStore';

const FORM: Array<{ field: PaperField; label: string; long?: boolean }> = [
  { field: 'title', label: 'Title' }, { field: 'author', label: 'Authors, like Lee, J., & Park, S.' }, { field: 'year', label: 'Year' },
  { field: 'publisher', label: 'Journal or publisher' }, { field: 'url', label: 'Link or DOI' },
  { field: 'question', label: 'Research question', long: true }, { field: 'method', label: 'Method', long: true },
  { field: 'sample', label: 'Sample' }, { field: 'findings', label: 'Findings', long: true }, { field: 'limitations', label: 'Limitations', long: true },
  { field: 'quote', label: 'A key quote, word for word, with its page', long: true },
];

/** The text shared for a review: the table, then the references, then a line on any paper left out. */
export function reviewExport(name: string, papers: Paper[]): string {
  const refs = referenceListApa(papers);
  const skipped = refs.skipped ? `\n\n${refs.skipped} paper(s) have no title and are left out of the references.` : '';
  return `# ${name}\n\n${matrixMarkdown(papers)}\n\n## References\n\n${refs.text}${skipped}`;
}

export const LiteratureReviewScreen: React.FC = () => {
  const { colors } = useTheme();
  const wide = useWideLayout();
  const { reviews, addReview, removeReview, savePaper, removePaper } = useLiteratureReviews();
  const [openId, setOpenId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [form, setForm] = useState<Partial<Record<PaperField, string>> | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const review = reviews.find((r) => r.id === openId) ?? null;
  const input = [styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }];
  const text = { color: colors.text };
  const muted = { color: colors.textMuted };

  const create = (): void => { const e = addReview(name); setNote(e ?? 'Review added.'); if (!e) setName(''); };
  const save = (): void => {
    if (!review || !form) return;
    const paper = cleanPaper(form, editing ?? `paper-${Date.now()}`);
    if (typeof paper === 'string') { setNote(paper); return; }
    const e = savePaper(review.id, paper);
    setNote(e ?? 'Paper saved.');
    if (!e) { setForm(null); setEditing(null); }
  };
  const share = (): void => {
    if (!review) return;
    Share.share({ title: review.name, message: reviewExport(review.name, review.papers) }).catch((e) => setNote(e instanceof Error ? e.message : String(e)));
  };
  const confirm = (title: string, act: () => void): void => Alert.alert(title, undefined, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: act }]);

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title={review ? review.name : 'Literature reviews'} onBack={review ? () => { setOpenId(null); setForm(null); } : undefined} />
      <ScrollView contentContainerStyle={[styles.body, wide.column]} keyboardShouldPersistTaps="handled" testID="literature-screen">
        {note ? <Text style={[styles.meta, muted]} testID="literature-note">{note}</Text> : null}
        {!review && (
          <>
            <Text style={[styles.meta, muted]}>Type in what each paper says. Atlantis lays the papers side by side and writes the APA references from your entries only.</Text>
            <View style={styles.row}>
              <TextInput style={[input, styles.grow]} value={name} onChangeText={setName} placeholder="Name of a new review" placeholderTextColor={colors.textMuted} testID="literature-new-name" />
              <Button title="Add" size="small" onPress={create} testID="literature-new" />
            </View>
            {reviews.map((r) => (
              <TouchableOpacity key={r.id} style={[styles.item, { borderColor: colors.border }]} onPress={() => setOpenId(r.id)} onLongPress={() => confirm(`Delete ${r.name}?`, () => removeReview(r.id))} testID={`literature-review-${r.id}`}>
                <Text style={[styles.text, text]}>{r.name}</Text>
                <Text style={[styles.meta, muted]}>{r.papers.length} paper{r.papers.length === 1 ? '' : 's'}</Text>
              </TouchableOpacity>
            ))}
          </>
        )}
        {review && !form && (
          <>
            <View style={styles.row}>
              <Button title="Add a paper" size="small" onPress={() => { setForm({}); setEditing(null); }} testID="literature-add-paper" />
              <Button title="Share table and references" size="small" variant="outline" onPress={share} disabled={!review.papers.length} testID="literature-share" />
            </View>
            {review.papers.map((p) => {
              const missing = gaps(p);
              return (
                <TouchableOpacity key={p.id} style={[styles.item, { borderColor: colors.border }]} testID={`literature-paper-${p.id}`}
                  onPress={() => { setForm(p as unknown as Partial<Record<PaperField, string>>); setEditing(p.id); }}
                  onLongPress={() => confirm(`Delete ${p.title}?`, () => removePaper(review.id, p.id))}>
                  <Text style={[styles.text, text]}>{apaReference(p)}</Text>
                  {p.findings ? <Text style={[styles.meta, { color: colors.textSecondary }]} numberOfLines={3}>{p.findings}</Text> : null}
                  <Text style={[styles.meta, { color: missing.length ? colors.warning : colors.textMuted }]}>{missing.length ? `Still missing: ${missing.join(', ')}` : 'Complete'}</Text>
                </TouchableOpacity>
              );
            })}
            {!review.papers.length && <Text style={[styles.meta, muted]}>No papers yet.</Text>}
          </>
        )}
        {review && form && (
          <>
            {FORM.map((f) => (
              <TextInput key={f.field} style={[input, f.long && styles.long]} multiline={f.long} value={form[f.field] ?? ''}
                onChangeText={(v) => setForm({ ...form, [f.field]: v })} placeholder={f.label} placeholderTextColor={colors.textMuted} testID={`literature-field-${f.field}`} />
            ))}
            <View style={styles.row}>
              <Button title="Save paper" size="small" onPress={save} testID="literature-save-paper" />
              <Button title="Cancel" size="small" variant="outline" onPress={() => { setForm(null); setEditing(null); }} />
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: SPACING.sm },
  grow: { flex: 1 },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs },
  long: { minHeight: 72, textAlignVertical: 'top' },
  item: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, gap: SPACING.xs },
  text: { ...TYPOGRAPHY.body },
  meta: { ...TYPOGRAPHY.meta },
});

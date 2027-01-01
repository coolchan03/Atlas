import { logIgnored } from '../utils/logIgnored';
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Button } from './Button';
import { useTheme } from '../theme';
import { workspaceDocument } from '../services/rag/documentWorkspace';
import { compareDocuments, reviewDocumentPair, type DocumentComparison, type MeaningReview } from '../study/documentCompare';
import type { RagDocument } from '../services/rag';
import { ErrorState } from './ErrorState';

function CompareBody({ projectId, docs }: { projectId: string; docs: RagDocument[] }) {
  const { colors } = useTheme();
  const [before, setBefore] = useState(docs[0]?.id);
  const [after, setAfter] = useState(docs[1]?.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<DocumentComparison | null>(null);
  const [review, setReview] = useState<{ index: number; result: MeaningReview } | null>(null);
  const [limit, setLimit] = useState(10);
  const run = async () => {
    if (busy || before === undefined || after === undefined || before === after) return;
    setBusy(true); setError(''); setResult(null); setReview(null); setLimit(10);
    try {
      const a = await workspaceDocument(projectId, before, 100_000);
      const b = await workspaceDocument(projectId, after, 100_000);
      setResult(compareDocuments(a, b));
    } catch (e) { setError(String((e as Error).message || e)); }
    finally { setBusy(false); }
  };
  const choose = (id: number, old: boolean) => {
    if (old) setBefore(id); else setAfter(id);
    setResult(null); setReview(null); setError('');
  };
  const picker = (old: boolean) => <View style={styles.group}>
    <Text style={{ color: colors.textSecondary }}>{old ? 'Before / original' : 'After / revised'}</Text>
    {docs.map(d => <TouchableOpacity key={d.id} disabled={busy} onPress={() => choose(d.id, old)} style={[styles.option, { borderColor: (old ? before : after) === d.id ? colors.primary : colors.border }]} accessibilityLabel={`${old ? "Before" : "After"} document: ${d.name}`}>
      <Text style={{ color: colors.text }}>{d.name}</Text>
    </TouchableOpacity>)}
  </View>;
  return <View style={styles.group}>
    <Text style={{ color: colors.textSecondary }}>Compares indexed passages, figures and dates without changing either document. Local AI review is optional and its quotes must match the source.</Text>
    {picker(true)}{picker(false)}
    <Button title={busy ? 'Working…' : 'Compare documents'} disabled={busy || before === after || before === undefined || after === undefined} onPress={() => run().catch(logIgnored('run()'))} testID="compare-project-documents" />
    {!!error && <ErrorState message={String(error)} retry={{ onPress: () => { run().catch(logIgnored('ProjectDocumentComparison retry')); }, disabled: busy }} />}
    {result && <View style={styles.group}>
      <Text style={{ color: colors.text }}>{result.unchanged} unchanged · {result.changes.length} related changes · {result.removed.length} unmatched original · {result.added.length} unmatched revised</Text>
      <Text style={{ color: colors.textSecondary }}>Related passages and possible conflicts require review; unmatched text may have been rephrased substantially.</Text>
      <ScrollView style={styles.results} nestedScrollEnabled contentContainerStyle={styles.group}>
        {result.changes.slice(0, limit).map((c, index) => <View key={index} style={[styles.option, { borderColor: colors.border }]}>
          <Text style={{ color: colors.text }}>{c.kind.toUpperCase()}: {c.reason}</Text>
          <Text selectable style={{ color: colors.textSecondary }}>Before: {c.before}</Text>
          <Text selectable style={{ color: colors.text }}>After: {c.after}</Text>
          <Button title="Review meaning with local AI" variant="outline" size="small" disabled={busy} onPress={() => {
            setBusy(true); setError(''); setReview(null);
            reviewDocumentPair(c.before, c.after).then(r => setReview({ index, result: r }), e => setError(String(e.message || e))).finally(() => setBusy(false)).catch(logIgnored('reviewDocumentPair(c.before, c.after).th'));
          }} />
          {review?.index === index && <Text selectable style={{ color: colors.text }}>AI suggestion ({review.result.relation}): {review.result.explanation}{'\n'}Before quote: {review.result.beforeQuote}{'\n'}After quote: {review.result.afterQuote}</Text>}
        </View>)}
        {result.removed.slice(0, limit).map((p, i) => <Text key={`b${i}`} selectable style={{ color: colors.textSecondary }}>Unmatched before: {p}</Text>)}
        {result.added.slice(0, limit).map((p, i) => <Text key={`a${i}`} selectable style={{ color: colors.text }}>Unmatched after: {p}</Text>)}
      </ScrollView>
      {limit < Math.max(result.changes.length, result.removed.length, result.added.length) && <Button title="Show more" variant="outline" onPress={() => setLimit(n => n + 20)} />}
    </View>}
  </View>;
}
export function ProjectDocumentComparison({ projectId, docs }: { projectId: string; docs: RagDocument[] }) {
  const [open, setOpen] = useState(false);
  if (docs.length < 2) return null;
  return <View style={styles.group}>
    <Button title={open ? 'Close document comparison' : 'Compare document versions'} variant="outline" onPress={() => setOpen(v => !v)} />
    {open && <CompareBody key={projectId} projectId={projectId} docs={docs} />}
  </View>;
}
const styles = StyleSheet.create({ group: { gap: 8, paddingVertical: 4 }, option: { padding: 8, gap: 6, borderWidth: 1, borderRadius: 8 }, results: { maxHeight: 420 } });

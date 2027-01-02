import React, { useEffect, useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../theme';
import { learningKnowledgeDb } from '../../learning/knowledgeDb';
import { MemoryLedger, type Experience } from '../../learning/memoryLedger';
import { sectionStyles as s } from './sectionStyles';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';

const ledger = new MemoryLedger(learningKnowledgeDb);
function MistakeCard({ item }: { item: Experience }) {
  const { colors } = useTheme();
  return <View style={[s.card, { borderColor: colors.border }]} testID={`learning-mistake-${item.id}`}>
    <Text style={[s.title, { color: colors.text }]}>{item.topic} - {item.outcome}</Text>
    <Text selectable style={[s.note, { color: colors.text }]}>{item.attempt}</Text>
    <Text selectable style={[s.note, { color: colors.textSecondary }]}>{item.correction ? `Recorded correction: ${item.correction}` : 'No correction recorded.'}</Text>
    <Text style={[s.small, { color: colors.textMuted }]}>{item.at.slice(0, 10)}</Text>
  </View>;
}
export function MistakeReviewSection({ refreshKey }: { refreshKey: number }) {
  const { colors } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const [history, setHistory] = useState<Experience[]>([]);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [again, setAgain] = useState(0);
  useEffect(() => {
    if (!expanded) return;
    try { setHistory(ledger.recentMistakes()); setError(''); }
    catch { setHistory([]); setError('Could not read mistake history. Refresh and try again.'); }
  }, [expanded, refreshKey, again]);
  const filter = query.trim().toLowerCase();
  const shown = history.filter(e => `${e.topic} ${e.attempt} ${e.correction ?? ''}`.toLowerCase().includes(filter));
  return <View style={[s.card, { borderColor: colors.border }]} testID="learning-mistakes">
    <TouchableOpacity onPress={() => setExpanded(v => !v)} accessibilityRole="button" accessibilityLabel={expanded ? 'Hide mistake library' : 'Show mistake library'} accessibilityState={{ expanded }} testID="learning-mistakes-toggle">
      <Text style={[s.title, { color: colors.text }]}>Mistake library {expanded ? '-' : '+'}</Text>
    </TouchableOpacity>
    <Text style={[s.note, { color: colors.textSecondary }]}>Recorded failures and corrections. Corrections are study leads, not verified evidence.</Text>
    {expanded && <>
      <TextInput value={query} onChangeText={setQuery} accessibilityLabel="Search recent mistakes" placeholder="Search recent mistakes" placeholderTextColor={colors.textMuted}
        style={[s.input, { borderColor: colors.border, color: colors.text }]} testID="learning-mistakes-search" />
      {!!error && <ErrorState message={String(error)} retry={{ onPress: () => setAgain(n => n + 1) }} />}
      {!error && !shown.length && (filter
        ? <EmptyState icon="search" title="No matching recorded mistakes" body="Try a different filter, or clear it to see every mistake." />
        : <EmptyState icon="list" title="No recorded mistakes yet" body="When a practice answer misses, it appears here for review." />)}
      {shown.slice(0, 40).map(e => <MistakeCard key={e.id} item={e} />)}
      {shown.length > 40 && <Text style={[s.note, { color: colors.textMuted }]}>Showing 40 of {shown.length} matches from the latest 100. Narrow the search to see others.</Text>}
    </>}
  </View>;
}

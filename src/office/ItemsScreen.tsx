import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ScreenHeader } from '../components/ScreenHeader';
import { useArtifacts } from '../artifacts/store';
import { ItemCard } from './ItemCard';

const FILTERS: Array<{ id: string; label: string; kinds: string[] }> = [
  { id: 'all', label: 'All', kinds: [] }, { id: 'documents', label: 'Documents', kinds: ['document', 'report'] }, { id: 'sheets', label: 'Sheets', kinds: ['sheet', 'dataset'] },
  { id: 'slides', label: 'Slides', kinds: ['slides'] }, { id: 'apps', label: 'Apps', kinds: ['app'] }, { id: 'other', label: 'Other', kinds: ['graph', 'transcript', 'other'] },
];

/** Everything the AI has made for the person in one place (not its tools: those have their own screen). Search, filter, open, edit by hand, favourite, copy, delete. */
export const ItemsScreen: React.FC = () => {
  const { colors } = useTheme();
  const artifacts = useArtifacts((s) => s.artifacts);
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const kinds = FILTERS.find((f) => f.id === filter)?.kinds ?? [];
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = artifacts.filter((a) => a.kind !== 'tool' && (!kinds.length || kinds.includes(a.kind)) && words.every((w) => a.title.toLowerCase().includes(w)))
    .sort((a, b) => Number(!!b.favorite) - Number(!!a.favorite) || b.updatedAt - a.updatedAt);
  const meta = { color: colors.textMuted, ...TYPOGRAPHY.meta };
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="My items" />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={meta}>Documents, sheets, slides, apps, datasets and more that the AI made. Ask it, for example: "Make a budget spreadsheet" or "Build an app that splits a bill".</Text>
        <TextInput value={query} onChangeText={setQuery} placeholder="Search by title" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} testID="items-search" />
        <View style={styles.row}>{FILTERS.map((f) => <Button key={f.id} title={f.label} variant="outline" active={filter === f.id} onPress={() => setFilter(f.id)} testID={`items-filter-${f.id}`} />)}</View>
        {shown.length === 0 && <Card testID="items-empty"><Text style={meta}>{artifacts.some((a) => a.kind !== 'tool') ? 'Nothing matches.' : 'Nothing yet.'}</Text></Card>}
        {shown.map((a) => <ItemCard key={a.id} artifact={a} />)}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  input: { borderWidth: 1, padding: SPACING.sm },
});

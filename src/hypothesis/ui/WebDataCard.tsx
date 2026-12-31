/** Gets data from the web: from a question, from a search, or from the address of a CSV file. */
import React, { useState } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../theme';
import { askModel } from '../../study/engine';
import { useHypothesisStore } from '../store';
import { runAutoTest, loadColumns } from '../autoTest';
import { DEFAULT_PLACE, fetchColumn, fetchCsvFromAddress, searchPublicData, type DataColumn, type DataHit } from '../webData';
import { ActionButton, LabeledInput, Notice } from './controls';
import { createHypothesisStyles } from './theme';
import { localDay } from '../../utils/localDay';

/** One task at a time, with what it is doing and how it ended. */
function useTask() {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const run = async (label: string, task: (step: (text: string) => void) => Promise<string>): Promise<void> => {
    setBusy(label); setError(''); setNotice('');
    try { setNotice(await task(setBusy)); }
    catch (e) { setError(String((e as Error)?.message ?? e)); }
    finally { setBusy(''); }
  };
  return { busy, error, notice, run };
}

export const WebDataCard: React.FC<{ onTested: () => void }> = ({ onTested }) => {
  const { colors } = useTheme();
  const styles = createHypothesisStyles(colors);
  const importDataset = useHypothesisStore((s) => s.importDataset);
  const task = useTask();
  const [question, setQuestion] = useState('');
  const [query, setQuery] = useState('');
  const [place, setPlace] = useState(DEFAULT_PLACE);
  const [address, setAddress] = useState('');
  const [hits, setHits] = useState<DataHit[]>([]);
  const [columns, setColumns] = useState<DataColumn[]>([]);
  const idle = !task.busy;

  const testQuestion = () => task.run('Starting', async (step) => {
    const result = await runAutoTest(question, { ask: askModel, onStep: step });
    if (result.runId) onTested();
    return result.summary.split('\n\n').slice(0, 2).join('\n\n');
  });
  const search = () => task.run('Searching public data', async () => {
    const found = await searchPublicData(query);
    setHits(found);
    return found.length ? `${found.length} results. Tap one to add it as a column.` : 'Nothing matched. Try other words.';
  });
  const add = (hit: DataHit) => task.run(`Loading ${hit.title}`, async () => {
    const next = [...columns, await fetchColumn(hit, place)];
    const loaded = loadColumns(next, place);
    if (!loaded.ok) throw new Error(loaded.error);
    setColumns(next);
    return `Loaded ${loaded.rows} rows. The last column added is the one a test predicts.`;
  });
  const openAddress = () => task.run('Downloading', async () => {
    const result = importDataset({ text: await fetchCsvFromAddress(address), source: { source: address.trim(), asOf: localDay() } });
    if (!result.ok) throw new Error(result.error);
    return 'Loaded the file from that address.';
  });

  return (
    <View style={styles.card} testID="hypothesis-web-data">
      <Text style={styles.sectionTitle}>Get data from the web</Text>
      <LabeledInput label="Ask a question" hint="The lab finds the data and tests it, for example: Does inflation affect unemployment in Canada?"
        value={question} onChangeText={setQuestion} testID="hypothesis-question" />
      <View style={styles.row}>
        <ActionButton label="Find data and test it" primary disabled={!idle || !question.trim()} onPress={() => { void testQuestion(); }} testID="hypothesis-auto-test" />
      </View>
      <LabeledInput label="Or search public data" hint="Economics, health, energy, people and more, from Our World in Data" value={query} onChangeText={setQuery} testID="hypothesis-web-query" />
      <LabeledInput label="Place" hint="A country, a region or World" value={place} onChangeText={setPlace} testID="hypothesis-web-place" />
      <View style={styles.row}>
        <ActionButton label="Search" disabled={!idle || !query.trim()} onPress={() => { void search(); }} testID="hypothesis-web-search" />
        {!!columns.length && <ActionButton label="Start a new table" onPress={() => setColumns([])} testID="hypothesis-web-clear" />}
      </View>
      {!!columns.length && <Text style={styles.small}>Columns: {columns.map((c) => c.title).join(', ')}</Text>}
      {hits.map((hit) => (
        <TouchableOpacity key={hit.slug} style={styles.tableRow} disabled={!idle} onPress={() => { void add(hit); }} accessibilityRole="button"
          accessibilityLabel={`Add ${hit.title}`} testID={`hypothesis-web-hit-${hit.slug}`}>
          <View style={styles.flexOne}>
            <Text style={styles.body}>{hit.title}</Text>
            <Text style={styles.muted} numberOfLines={2}>{hit.subtitle || hit.source}</Text>
          </View>
        </TouchableOpacity>
      ))}
      <LabeledInput label="Or the web address of a CSV file" value={address} onChangeText={setAddress} testID="hypothesis-web-address" />
      <View style={styles.row}>
        <ActionButton label="Download" disabled={!idle || !address.trim()} onPress={() => { void openAddress(); }} testID="hypothesis-web-download" />
      </View>
      {!!task.busy && <View style={styles.row}><ActivityIndicator color={colors.primary} /><Text style={styles.small} testID="hypothesis-web-busy">{task.busy}</Text></View>}
      <Notice text={task.error} tone="error" testID="hypothesis-web-error" />
      <Notice text={task.notice} tone="success" testID="hypothesis-web-notice" />
    </View>
  );
};

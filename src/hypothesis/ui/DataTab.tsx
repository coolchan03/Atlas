/** Data tab: get data from the web, paste it or open a file, and see its shape. */
import React, { useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import RNFS from 'react-native-fs';
import { pick, types, isErrorWithCode, errorCodes } from '@react-native-documents/picker';
import { useTheme } from '../../theme';
import { useHypothesisStore } from '../store';
import { datasetSummary, MAX_CSV_CHARS } from '../dataset';
import { ActionButton, LabeledInput, Notice } from './controls';
import { createHypothesisStyles } from './theme';
import { WebDataCard } from './WebDataCard';

const EXAMPLE = 'date,spread,return\n2024-01-02,1.20,0.010\n2024-02-01,1.35,-0.004\n2024-03-01,0.95,0.018';
const SOURCE_FIELDS: Array<{ key: 'source' | 'asOf' | 'revision'; label: string; hint: string }> = [
  { key: 'source', label: 'Source', hint: 'Where the rows come from, for example a central bank CSV export' },
  { key: 'asOf', label: 'As-of date', hint: 'The snapshot or release date of this file' },
  { key: 'revision', label: 'Revision', hint: 'Release name, vintage or version, if the source has one' },
];

export const DataTab: React.FC<{ onTested?: () => void }> = ({ onTested }) => {
  const { colors } = useTheme();
  const styles = createHypothesisStyles(colors);
  const dataset = useHypothesisStore((s) => s.dataset);
  const sourceDraft = useHypothesisStore((s) => s.sourceDraft);
  const importDataset = useHypothesisStore((s) => s.importDataset);
  const setSource = useHypothesisStore((s) => s.setSource);
  const [text, setText] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [showNotes, setShowNotes] = useState(false);

  const onImport = (): void => {
    setError(''); setNotice('');
    const result = importDataset({ text });
    if (!result.ok) { setError(result.error ?? 'The CSV could not be read.'); return; }
    const next = useHypothesisStore.getState().dataset;
    setNotice(next ? `Imported. ${datasetSummary(next)}` : 'Imported.');
  };

  const onPickFile = async (): Promise<void> => {
    setError(''); setNotice('');
    try {
      const [file] = await pick({ mode: 'open', type: [types.allFiles], allowMultiSelection: false });
      if (!file) return;
      if (file.size != null && file.size > MAX_CSV_CHARS * 2) throw new Error('That file is too large for Hypothesis Lab.');
      const path = decodeURIComponent(file.uri).replace(/^file:\/\//, '');
      const content = await RNFS.readFile(path, 'utf8');
      if (content.startsWith('PK\u0003\u0004') || /\.xlsx$/i.test(file.name ?? '')) {
        throw new Error('XLSX files cannot be read here. In your spreadsheet app use Save as or Export, choose CSV, then import that file.');
      }
      setText(content);
      const result = importDataset({ text: content, fileName: file.name ?? undefined });
      if (!result.ok) { setError(result.error ?? 'The CSV could not be read.'); return; }
      const next = useHypothesisStore.getState().dataset;
      setNotice(next ? `Imported ${file.name ?? 'file'}. ${datasetSummary(next)}` : 'Imported.');
    } catch (e) {
      if (isErrorWithCode(e) && e.code === errorCodes.OPERATION_CANCELED) return;
      setError(String((e as Error)?.message ?? e));
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" testID="hypothesis-data-tab">
      <Text style={styles.pageTitle}>Your data</Text>
      <Text style={styles.small}>
        Get it from the web, paste it, or open a CSV file. Keep rows oldest first and add a date column. XLSX files are
        not read here; export the sheet as CSV first.
      </Text>
      <WebDataCard onTested={onTested ?? (() => undefined)} />
      <View style={styles.card}>
        <Text style={styles.label}>CSV text</Text>
        <Text style={styles.small}>First row is the header. Quoted cells, commas and missing values are supported.</Text>
        <TextInput
          style={[styles.input, styles.multiline]}
          value={text}
          onChangeText={setText}
          placeholder={EXAMPLE}
          placeholderTextColor={colors.textMuted}
          multiline
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel="CSV text"
          testID="hypothesis-csv-text"
        />
        <View style={styles.row}>
          <ActionButton label="Import CSV" onPress={onImport} primary testID="hypothesis-import-csv" />
          <ActionButton label="Import CSV file" onPress={() => { void onPickFile(); }} testID="hypothesis-import-file" />
        </View>
      </View>
      <View style={styles.row}>
        <ActionButton label={showNotes ? 'Hide source notes' : 'Add source notes (optional)'} onPress={() => setShowNotes(!showNotes)} testID="hypothesis-source-notes" />
      </View>
      {showNotes && SOURCE_FIELDS.map((field) => (
        <LabeledInput key={field.key} label={field.label} hint={field.hint} value={sourceDraft[field.key]}
          onChangeText={(value) => setSource({ [field.key]: value })} testID={`hypothesis-source-${field.key}`} />
      ))}
      <Notice text={error} tone="error" testID="hypothesis-data-error" />
      <Notice text={notice} tone="success" testID="hypothesis-data-notice" />
      {dataset && (
        <View style={styles.card} testID="hypothesis-dataset">
          <Text style={styles.sectionTitle}>Imported data</Text>
          <Text style={styles.body}>{datasetSummary(dataset)}</Text>
          <Text style={styles.muted} testID="hypothesis-data-hash">SHA-256: {dataset.hash}</Text>
          <Text style={styles.small}>Source: {dataset.source.source} | as-of: {dataset.source.asOf || 'not recorded'} | revision: {dataset.source.revision || 'not recorded'}</Text>
          {dataset.warnings.map((warning) => <Text key={warning} style={styles.small} testID="hypothesis-data-warning">{`- ${warning}`}</Text>)}
          {dataset.columns.map((column) => (
            <View key={column.name} style={styles.tableRow}>
              <Text style={[styles.body, styles.flexOne]}>{column.name}</Text>
              <Text style={styles.small}>{column.type}{column.missing ? `, ${column.missing} missing` : ''}</Text>
            </View>
          ))}
          <Text style={styles.label}>First rows</Text>
          {dataset.rows.slice(0, 3).map((row, index) => (
            <Text key={index} style={styles.muted} numberOfLines={2}>{JSON.stringify(row)}</Text>
          ))}
        </View>
      )}
    </ScrollView>
  );
};

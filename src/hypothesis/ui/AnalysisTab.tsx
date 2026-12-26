/** Shared analysis tab in Hypothesis Lab: runs the same engine and presentation as Statistics. */
import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useTheme } from '../../theme';
import { useNavigation } from '@react-navigation/native';
import { useHypothesisStore } from '../store';
import { datasetToTable } from '../dataset';
import { openDatasetInStatistics } from '../handoff';
import { ActionButton, Notice } from './controls';
import { createHypothesisStyles } from './theme';
import { StatisticsAnalysisPanel } from '../../components/StatisticsAnalysisPanel';

/** Uses the same analysis engine, charts and presentation model as the Statistics screen. */
export const AnalysisTab: React.FC<{ onOpenStatistics?: () => void }> = ({ onOpenStatistics }) => {
  const { colors } = useTheme();
  const styles = createHypothesisStyles(colors);
  const navigation = useNavigation<any>();
  const dataset = useHypothesisStore((s) => s.dataset);
  const [notice, setNotice] = React.useState('');
  const table = React.useMemo(() => (dataset ? datasetToTable(dataset) : null), [dataset]);

  if (!dataset) {
    return (
      <ScrollView contentContainerStyle={styles.content} testID="hypothesis-analysis-tab">
        <Text style={styles.pageTitle}>Shared analysis</Text>
        <Text style={styles.small}>Import a CSV or send a table from Statistics first. Then run descriptive stats, t-tests, correlation or ANOVA here with the same engine and charts.</Text>
      </ScrollView>
    );
  }

  const onOpen = () => {
    if (onOpenStatistics) { onOpenStatistics(); return; }
    const opened = openDatasetInStatistics(navigation, dataset);
    if (!opened) setNotice('Import a dataset first.');
  };

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" testID="hypothesis-analysis-tab">
      <Text style={styles.pageTitle}>Shared analysis</Text>
      <Text style={styles.small}>This tab uses the same analysis engine, presentation model and interactive charts as Statistics. It works on the imported dataset, with or without a locked protocol.</Text>
      <View style={styles.row}>
        <ActionButton label="Open this data in Statistics" onPress={onOpen} testID="hypothesis-analysis-open-statistics" />
      </View>
      <Notice text={notice} tone="error" testID="hypothesis-analysis-notice" />
      <StatisticsAnalysisPanel table={table} testIDPrefix="hypothesis-analysis" initialKind="correlation" />
      <Text style={styles.small} testID="hypothesis-analysis-footnote">Analysis here is exploratory. The locked protocol and report tab stay separate from exploratory tests.</Text>
    </ScrollView>
  );
};

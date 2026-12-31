/**
 * Statistics and Hypothesis Lab: get data (from the web, a file or a paste), explore it, fit a regression, test a
 * protocol in time order, read the report, run Python on it, and optionally keep an append-only daily paper test.
 * Trading results here are paper-only. No broker, order or real-money action exists in this screen.
 */
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { ScreenHeader } from '../components/ScreenHeader';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useHypothesisStore } from './store';
import { defaultEvalConfig } from './protocol';
import { ProtocolTab } from './ui/ProtocolTab';
import { DataTab } from './ui/DataTab';
import { TestTab } from './ui/TestTab';
import { ResultsTab } from './ui/ResultsTab';
import { PaperTab } from './ui/PaperTab';
import { AnalysisTab } from './ui/AnalysisTab';
import { CodeTab } from './ui/CodeTab';
import { StatisticsPanel } from '../screens/StatisticsPanel';
import { datasetToCsv } from './dataset';
import { takeStatisticsHandoff } from '../statistics/handoff';
import { ActionGateNotice } from '../components/ActionGate';
import { useScreenGuard } from '../platform/actionReadiness';

export type LabTabId = 'data' | 'analysis' | 'regression' | 'protocol' | 'test' | 'report' | 'code' | 'paper';

const TABS: Array<{ id: LabTabId; label: string }> = [
  { id: 'data', label: 'Data' },
  { id: 'analysis', label: 'Analysis' },
  { id: 'regression', label: 'Regression' },
  { id: 'protocol', label: 'Protocol' },
  { id: 'test', label: 'Test' },
  { id: 'report', label: 'Report' },
  { id: 'code', label: 'Code' },
  { id: 'paper', label: 'Paper test' },
];
const TITLE = 'Statistics and Hypothesis Lab';

export const HypothesisLabScreen: React.FC<{ embedded?: boolean; projectId?: string; initialTab?: LabTabId }> = ({ embedded = false, projectId, initialTab = 'data' }) => {
  const { colors } = useTheme();
  const [tab, setTab] = useState<LabTabId>(initialTab);
  const dataset = useHypothesisStore((s) => s.dataset);
  const config = useHypothesisStore((s) => s.config);
  const protocol = useHypothesisStore((s) => s.protocol);
  const draftBaseline = useHypothesisStore((s) => s.draft.baseline);
  const setConfig = useHypothesisStore((s) => s.setConfig);
  const navigation = useNavigation<any>();
  const screenGuard = useScreenGuard('HypothesisLab');

  const toData = () => setTab('data');
  /** A table typed into the Regression tab becomes the lab's data, so every other tab can use it. */
  const useTable = (text: string) => {
    if (useHypothesisStore.getState().importDataset({ text, source: { source: 'Typed or pasted table' } }).ok) setTab('data');
  };

  useEffect(() => {
    if (dataset && !config) setConfig(defaultEvalConfig(dataset, protocol?.baseline ?? draftBaseline));
  }, [dataset, config, protocol?.baseline, draftBaseline, setConfig]);

  useEffect(() => {
    const applyHandoff = () => {
      const handoff = takeStatisticsHandoff();
      if (!handoff) return;
      const imported = useHypothesisStore.getState().importDataset({ text: handoff.dataText, fileName: handoff.fileName, source: { source: handoff.fileName } });
      if (imported.ok) setTab('data');
    };
    applyHandoff();
    const unsubscribe = navigation?.addListener?.('focus', applyHandoff);
    return () => { if (typeof unsubscribe === 'function') unsubscribe(); };
  }, [navigation]);

  if (screenGuard.checked && !screenGuard.allowed) {
    return (
      <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={embedded ? [] : ['top']} testID="hypothesis-lab">
        {!embedded && <ScreenHeader title={TITLE} />}
        <View style={styles.fill}>
          <ActionGateNotice message={screenGuard.notice || screenGuard.reason} testID="hypothesis-lab-blocked" />
        </View>
      </SafeAreaView>
    );
  }
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={embedded ? [] : ['top']}>
      {!embedded && <ScreenHeader title={TITLE} />}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabScroll}
        contentContainerStyle={[styles.tabBar, { borderBottomColor: colors.border, backgroundColor: colors.background }]}
        accessibilityRole="tablist"
      >
        {TABS.map((item) => {
          const active = item.id === tab;
          return (
            <TouchableOpacity
              key={item.id}
              style={[styles.tab, { borderColor: active ? colors.primary : colors.border, backgroundColor: colors.surface }]}
              onPress={() => setTab(item.id)}
              accessibilityRole="tab"
              accessibilityLabel={`Hypothesis Lab tab ${item.label}`}
              accessibilityState={{ selected: active }}
              testID={`hypothesis-tab-${item.id}`}
            >
              <Text style={[styles.tabText, { color: active ? colors.primary : colors.textSecondary }]}>{item.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
      <View style={styles.fill} testID={projectId ? `hypothesis-lab-${projectId}` : 'hypothesis-lab'}>
        {tab === 'data' && <DataTab onTested={() => setTab('report')} />}
        {tab === 'analysis' && <AnalysisTab onNeedData={toData} onOpenStatistics={() => setTab('regression')} />}
        {tab === 'regression' && <StatisticsPanel labData={dataset ? datasetToCsv(dataset) : ''} onUseInLab={useTable} />}
        {tab === 'protocol' && <ProtocolTab />}
        {tab === 'test' && <TestTab onRan={() => setTab('report')} onNeedData={toData} />}
        {tab === 'report' && <ResultsTab onPaperStarted={() => setTab('paper')} onNeedData={toData} onOpenRegression={() => setTab('regression')} />}
        {tab === 'code' && <CodeTab />}
        {tab === 'paper' && <PaperTab onNeedRun={() => setTab('test')} />}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  tabScroll: { flexGrow: 0, flexShrink: 0 },
  tabBar: { gap: SPACING.xs, paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm, borderBottomWidth: 1 },
  tab: { minHeight: 48, justifyContent: 'center', paddingHorizontal: SPACING.md, borderRadius: 12, borderWidth: 1 },
  tabText: { ...TYPOGRAPHY.bodySmall },
});

/**
 * Hypothesis Lab (S3-02): record a test protocol, import user-owned data, run a time-ordered reproducible
 * baseline test, read or edit the report, and optionally start an append-only daily paper test.
 * Trading results here are paper-only. No broker, order or real-money action exists in this screen.
 */
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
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

type TabId = 'protocol' | 'data' | 'test' | 'report' | 'paper';

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'protocol', label: 'Protocol' },
  { id: 'data', label: 'Data' },
  { id: 'test', label: 'Test' },
  { id: 'report', label: 'Report' },
  { id: 'paper', label: 'Paper test' },
];

export const HypothesisLabScreen: React.FC<{ embedded?: boolean; projectId?: string }> = ({ embedded = false, projectId }) => {
  const { colors } = useTheme();
  const [tab, setTab] = useState<TabId>('protocol');
  const dataset = useHypothesisStore((s) => s.dataset);
  const config = useHypothesisStore((s) => s.config);
  const protocol = useHypothesisStore((s) => s.protocol);
  const draftBaseline = useHypothesisStore((s) => s.draft.baseline);
  const setConfig = useHypothesisStore((s) => s.setConfig);

  useEffect(() => {
    if (dataset && !config) setConfig(defaultEvalConfig(dataset, protocol?.baseline ?? draftBaseline));
  }, [dataset, config, protocol?.baseline, draftBaseline, setConfig]);

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={embedded ? [] : ['top']}>
      {!embedded && <ScreenHeader title="Hypothesis Lab" />}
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
              accessibilityRole="button"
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
        {tab === 'protocol' && <ProtocolTab />}
        {tab === 'data' && <DataTab />}
        {tab === 'test' && <TestTab onRan={() => setTab('report')} />}
        {tab === 'report' && <ResultsTab onPaperStarted={() => setTab('paper')} />}
        {tab === 'paper' && <PaperTab />}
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

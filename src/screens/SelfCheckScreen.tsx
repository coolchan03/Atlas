import React, { useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useWideLayout } from '../hooks/useWideLayout';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ScreenHeader } from '../components/ScreenHeader';
import { useNavigation } from '@react-navigation/native';
import { useProjectStore } from '../stores/projectStore';
import { useCpa } from '../cpa/store';
import { defaultChecks, runChecks, summarize, type Check, type CheckResult } from '../diagnostics/selfCheck';
import { HealthPanel } from '../health/HealthScreen';
import { WeeklySessionCard } from '../therapy/WeeklySessionCard';
import { DiagnosticsPanel } from '../diagnostics/DiagnosticsPanel';
import { ReleaseCheckSection } from '../components/ReleaseCheckSection';
import { formatBuildStampLines, getBuildStamp } from '../utils/buildStamp';
import { CopyButton } from '../components/CopyButton';

const ICON = { pass: 'check-circle', fail: 'x-circle', skip: 'minus-circle' } as const;

/** Tries each thing the app needs for studying on this phone and says what works, what does not and why. */
export const SelfCheckScreen: React.FC<{ checks?: Check[] }> = ({ checks }) => {
  const wide = useWideLayout();
  const { colors } = useTheme();
  const [results, setResults] = useState<CheckResult[]>([]);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);
  const [runError, setRunError] = useState('');
  const runningRef = useRef(false);
  const [buildLines] = useState(() => formatBuildStampLines(getBuildStamp()));
  const navigation = useNavigation<any>();
  const colorFor = (s: CheckResult['status']) => (s === 'pass' ? colors.primary : s === 'fail' ? colors.error : colors.textMuted);

  const run = async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    setRunning(true); setDone(false); setResults([]); setRunError('');
    // The library check uses the CPA folder when there is one, else the first project.
    const projects = useProjectStore.getState().projects;
    const projectId = useCpa.getState().groupProjectId ?? projects[0]?.id;
    try {
      await runChecks(checks ?? defaultChecks(projectId), (r) => setResults((all) => [...all, r]));
      setDone(true);
    } catch (error) {
      setRunError(error instanceof Error ? error.message : 'The checks could not run. Try again.');
    } finally {
      runningRef.current = false;
      setRunning(false);
    }
  };

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Self-check" />
      <ScrollView contentContainerStyle={[styles.body, wide.column]}>
        <Text style={[styles.note, { color: colors.textSecondary }]}>Tries the pieces studying depends on, on this phone: the model, the search of your documents, reading scans, looking things up online, the voice, the lock-screen controls and free space. Nothing is changed or sent anywhere except one test search.</Text>
        <View style={[styles.provenance, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="selfcheck-build-provenance">
          <Text style={[styles.provenanceTitle, { color: colors.text }]}>Build provenance</Text>
          {buildLines.map((line, index) => (
            <Text key={line} style={[styles.note, { color: colors.textSecondary }]} testID={`selfcheck-build-line-${index}`}>{line}</Text>
          ))}
        </View>
        <Button title={running ? 'Checking…' : 'Run the checks'} onPress={run} disabled={running} testID="selfcheck-run" />
        <Button title="Open feature tests" variant="outline" onPress={() => navigation.navigate('QualityChecklist')} testID="selfcheck-feature-tests" />
        <DiagnosticsPanel />
        <ReleaseCheckSection />
        {running && <ActivityIndicator color={colors.primary} accessibilityLabel="Running checks" testID="selfcheck-progress" />}
        {!!runError && <Text accessibilityRole="alert" style={[styles.note, { color: colors.error }]} testID="selfcheck-error">{runError}</Text>}
        {done && <Text style={[styles.summary, { color: colors.text }]} testID="selfcheck-summary" accessibilityLiveRegion="polite">{summarize(results)}</Text>}
        {done && <CopyButton text={[...buildLines, summarize(results), ...results.map((r) => `${r.name}: ${r.status}. ${r.detail}`)].join('\n')} label="Copy the report" testID="selfcheck-copy" />}
        {results.map((r) => (
          <Card key={r.id} style={styles.card} testID={`selfcheck-${r.id}`}>
            <View accessible accessibilityLabel={`${r.name}: ${r.status}. ${r.detail}`} style={styles.cardBody}>
              <View style={styles.head}>
                <Icon name={ICON[r.status]} size={18} color={colorFor(r.status)} />
                <Text style={[styles.name, { color: colors.text }]}>{r.name}</Text>
              </View>
              <Text style={{ color: colors.textSecondary }}>{r.detail}</Text>
            </View>
          </Card>
        ))}
        <Text style={[styles.heading, { color: colors.text }]}>Health</Text>
        <WeeklySessionCard />
        <HealthPanel />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 80 },
  note: { ...TYPOGRAPHY.bodySmall },
  summary: { ...TYPOGRAPHY.body },
  card: { gap: SPACING.xs },
  cardBody: { gap: SPACING.xs },
  head: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  name: { ...TYPOGRAPHY.h3 },
  heading: { ...TYPOGRAPHY.h2, marginTop: SPACING.lg },
  provenance: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, gap: 2 },
  provenanceTitle: { ...TYPOGRAPHY.bodySmall },
});

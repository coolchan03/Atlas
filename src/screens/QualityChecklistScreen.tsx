import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Clipboard, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ScreenHeader } from '../components/ScreenHeader';
import { qualityChecks } from '../diagnostics/qualityChecks';
import { runChecks, summarize, type Check, type CheckResult } from '../diagnostics/selfCheck';

const ICON: Record<CheckResult['status'], string> = { pass: 'check-circle', fail: 'x-circle', skip: 'minus-circle' };

const statusWord = (status: CheckResult['status']): string => (status === 'pass' ? 'PASS' : status === 'fail' ? 'FAIL' : 'SKIP');
const formatMs = (ms: number): string => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(2)} s`);

/** Runs automated tests for the main features on this device and shows what passed, failed or was skipped. */
export const QualityChecklistScreen: React.FC<{ checks?: Check[] }> = ({ checks }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [results, setResults] = useState<CheckResult[]>([]);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);
  const [copied, setCopied] = useState(false);
  const colorFor = (status: CheckResult['status']) => (status === 'pass' ? colors.primary : status === 'fail' ? colors.error : colors.textMuted);

  const run = useCallback(async () => {
    setRunning(true);
    setDone(false);
    setResults([]);
    setCopied(false);
    try {
      await runChecks(checks ?? qualityChecks(), (r) => setResults((all) => [...all, r]));
    } finally {
      setRunning(false);
      setDone(true);
    }
  }, [checks]);

  useEffect(() => {
    void run();
  }, [run]);

  const totalMs = results.reduce((sum, r) => sum + r.ms, 0);

  const copyReport = useCallback(() => {
    const lines = results.map((r) => `${statusWord(r.status)} ${r.name} (${formatMs(r.ms)}): ${r.detail}`);
    Clipboard.setString([`Feature tests: ${summarize(results)} Total time: ${formatMs(totalMs)}.`, '', ...lines].join('\n'));
    setCopied(true);
  }, [results, totalMs]);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScreenHeader title="Feature tests" />
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.note}>
          Runs automated tests for the main features this device has: the model, coding, tools, following steps, writing a book, and agent and computer control. It does not send anything or change your files. Each test shows how long it took.
        </Text>
        <Button
          title={running ? 'Running tests…' : done ? 'Run tests again' : 'Run tests'}
          onPress={run}
          disabled={running}
          testID="quality-check-run"
        />
        {running && <ActivityIndicator color={colors.primary} />}
        {done && (
          <View style={styles.summaryBox}>
            <Text style={styles.summary} testID="quality-check-summary">
              {summarize(results)}
            </Text>
            <Text style={styles.summaryTime} testID="quality-check-total">
              Total time: {formatMs(totalMs)}
            </Text>
          </View>
        )}
        {results.map((r) => (
          <Card key={r.id} style={styles.card} testID={`quality-check-${r.id}`}>
            <View style={styles.head}>
              <Icon name={ICON[r.status]} size={18} color={colorFor(r.status)} />
              <Text style={styles.name}>{r.name}</Text>
              <Text style={styles.time} testID={`quality-check-${r.id}-time`}>{formatMs(r.ms)}</Text>
            </View>
            <Text style={styles.detail}>{r.detail}</Text>
          </Card>
        ))}
        {done && results.length > 0 && (
          <TouchableOpacity onPress={copyReport} testID="quality-check-copy" style={styles.copyButton}>
            <Text style={styles.copyText}>{copied ? 'Copied' : 'Copy report'}</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors, _shadows: ThemeShadows) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  body: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 80 },
  note: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary },
  summaryBox: { gap: SPACING.xs },
  summary: { ...TYPOGRAPHY.body, color: colors.text },
  summaryTime: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary },
  card: { gap: SPACING.xs },
  head: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm },
  name: { ...TYPOGRAPHY.h3, color: colors.text, flex: 1 },
  time: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted },
  detail: { color: colors.textSecondary },
  copyButton: { alignSelf: 'flex-start' as const, borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm },
  copyText: { ...TYPOGRAPHY.body, color: colors.text },
});

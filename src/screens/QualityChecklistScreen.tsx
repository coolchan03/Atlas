import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Clipboard, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useWideLayout } from '../hooks/useWideLayout';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ScreenHeader } from '../components/ScreenHeader';
import { ShellyArt } from '../assistant/ShellyArt';
import { qualityChecks } from '../diagnostics/qualityChecks';
import { reviewChecks } from '../diagnostics/reviewChecks';
import { holdBackgroundWork, holdScreenAwake, refreshPower, releaseScreenAwake } from '../atlasTools/runtimePower';
import { runChecks, summarize, type Check, type CheckResult } from '../diagnostics/selfCheck';
import { currentTarget } from '../platform/featureSupport';

const ICON: Record<CheckResult['status'], string> = { pass: 'check-circle', fail: 'x-circle', skip: 'minus-circle' };
const QUICK_LABEL = 'Feature tests';
const REVIEW_LABEL = 'Overnight review';

/** What quick tests cover on this build: browser control needs a WebView, screen control needs the Windows app. */
function quickTestsNote(): string {
  const target = currentTarget();
  const control = target === 'windows' ? 'agent and computer control.' : 'agent control.';
  const browser = target === 'web' ? '' : ' For browser control, the model opens example.com and presses a real link.';
  return `Quick tests ask the loaded model to use each main feature: coding, tools, switching agents, following steps, writing a book, and ${control}${browser} The overnight review also checks writing, study, dates, memory, files, web search and reading a web page. It runs the real tools on this device and checks what the model called and what came back. During a test run, the screen stays awake and work can continue in the background. It removes its test memory. If no model is loaded, the tests skip. It does not send anything or change your files. Each test shows how long it took.`;
}

const statusWord = (status: CheckResult['status']): string => (status === 'pass' ? 'PASS' : status === 'fail' ? 'FAIL' : 'SKIP');
const formatMs = (ms: number): string => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(2)} s`);

/** Runs automated tests for the main features on this device and shows what passed, failed or was skipped. */
export const QualityChecklistScreen: React.FC<{ checks?: Check[]; reviewSuite?: Check[] }> = ({ checks, reviewSuite }) => {
  const wide = useWideLayout();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [results, setResults] = useState<CheckResult[]>([]);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);
  const [copied, setCopied] = useState(false);
  const [reportLabel, setReportLabel] = useState(QUICK_LABEL);
  const runningRef = useRef(false);
  const releaseRef = useRef<() => void>(() => undefined);
  const colorFor = (status: CheckResult['status']) => (status === 'pass' ? colors.primary : status === 'fail' ? colors.error : colors.textMuted);

  const runSuite = useCallback(async (suite: Check[], label: string, keepAwake: boolean) => {
    if (runningRef.current) return;
    runningRef.current = true;
    setRunning(true);
    setDone(false);
    setResults([]);
    setCopied(false);
    setReportLabel(label);
    let timer: ReturnType<typeof setInterval> | undefined;
    const release = () => {
      if (timer) { clearInterval(timer); timer = undefined; }
      releaseScreenAwake('feature-review');
      holdBackgroundWork('feature-review', false);
    };
    releaseRef.current = release;
    if (keepAwake) {
      holdScreenAwake('feature-review');
      holdBackgroundWork('feature-review', true);
      timer = setInterval(refreshPower, 15000);
    }
    try {
      await runChecks(suite, (r) => setResults((all) => [...all, r]));
    } finally {
      release();
      releaseRef.current = () => undefined;
      runningRef.current = false;
      setRunning(false);
      setDone(true);
    }
  }, []);

  const runQuick = useCallback(() => {
    void runSuite(checks ?? qualityChecks(), QUICK_LABEL, true);
  }, [checks, runSuite]);

  const runReview = useCallback(() => {
    void runSuite([...(checks ?? qualityChecks()), ...(reviewSuite ?? reviewChecks())], REVIEW_LABEL, true);
  }, [checks, reviewSuite, runSuite]);

  useEffect(() => {
    runQuick();
  }, [runQuick]);

  useEffect(() => () => releaseRef.current(), []);

  const totalMs = results.reduce((sum, r) => sum + r.ms, 0);
  const failed = results.some((r) => r.status === 'fail');
  const shellyVariant = !done ? 'review' : failed ? 'alert' : 'celebrate';

  const copyReport = useCallback(() => {
    const lines = results.map((r) => `${statusWord(r.status)} ${r.name} (${formatMs(r.ms)}): ${r.detail}`);
    Clipboard.setString([`${reportLabel}: ${summarize(results)} Total time: ${formatMs(totalMs)}.`, '', ...lines].join('\n'));
    setCopied(true);
  }, [results, totalMs, reportLabel]);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScreenHeader title="Feature tests" />
      <ScrollView contentContainerStyle={[styles.body, wide.column]}>
        <View style={styles.artWrap}>
          <ShellyArt size={96} variant={shellyVariant} testID="shelly-review-art" />
        </View>
        <Text style={styles.note}>
          {quickTestsNote()}
        </Text>
        <Button
          title={running ? 'Running tests…' : done && reportLabel === QUICK_LABEL ? 'Run quick tests again' : 'Run quick tests'}
          onPress={runQuick}
          disabled={running}
          testID="quality-check-run"
        />
        <Button
          title={running ? 'Review running…' : 'Run overnight review'}
          variant="outline"
          onPress={runReview}
          disabled={running}
          testID="quality-review-run"
        />
        {running && <ActivityIndicator color={colors.primary} />}
        {done && (
          <View style={styles.summaryBox}>
            <Text style={styles.reportLabel} testID="quality-check-report-label">{reportLabel}</Text>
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
              <Icon name={ICON[r.status]} size={18} color={colorFor(r.status)} accessibilityLabel={statusWord(r.status)} />
              <Text style={styles.name}>{r.name}</Text>
              <Text style={styles.time} testID={`quality-check-${r.id}-time`}>{formatMs(r.ms)}</Text>
            </View>
            <Text style={styles.detail}>{r.detail}</Text>
          </Card>
        ))}
        {done && results.length > 0 && (
          <TouchableOpacity onPress={copyReport} testID="quality-check-copy" style={styles.copyButton} accessibilityRole="button" accessibilityLabel={copied ? 'Report copied' : 'Copy report'}>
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
  artWrap: { alignItems: 'center' as const },
  note: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary },
  summaryBox: { gap: SPACING.xs },
  reportLabel: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted },
  summary: { ...TYPOGRAPHY.body, color: colors.text },
  summaryTime: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary },
  card: { gap: SPACING.xs },
  head: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm },
  name: { ...TYPOGRAPHY.h3, color: colors.text, flex: 1 },
  time: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted },
  detail: { color: colors.textSecondary },
  copyButton: { alignSelf: 'flex-start' as const, borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: SPACING.md, minHeight: SIZES.touchTarget, justifyContent: 'center' as const },
  copyText: { ...TYPOGRAPHY.body, color: colors.text },
});

import React, { useEffect, useRef, useState } from 'react';
import { View, Text } from 'react-native';
import { useThemedStyles } from '../../theme/useThemedStyles';
import type { ThemeColors } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { Button } from '../../components/Button';
import { completeSmallTask } from '../../services/engines';
import type { Message } from '../../types';
import { useAppStore } from '../../stores';
import { ROLE_LABEL, passRateText, type BenchmarkRole } from '../../learning/roleBenchmark';
import { useRoleBenchmarks } from '../../learning/roleBenchmarkStore';
import { logIgnored } from '../../utils/logIgnored';

const ROLES = Object.keys(ROLE_LABEL) as BenchmarkRole[];

/** The model's pass rate on each role's benchmark. Measure asks the active text model every question in the set. */
export const RoleBenchmarkCard: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const results = useRoleBenchmarks((s) => s.results);
  const measuring = useRoleBenchmarks((s) => s.measuring);
  const measure = useRoleBenchmarks((s) => s.measure);
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const ask = async (question: string): Promise<string> => {
    const message: Message = { id: `bench-${Date.now()}`, role: 'user', content: question, timestamp: Date.now() };
    return completeSmallTask([message], 'The model is busy with a chat answer. Measure again when it finishes.');
  };

  const measureRoles = () => {
    if (measuring !== null) return;
    setError(null);
    const modelId = useAppStore.getState().activeModelId;
    // runExam records an inference failure as an ungraded 0 of 5. Keep the first failure here and roll back
    // the saved score, so a busy or failed model shows an error instead of a false 0% pass rate.
    const runRole = async (role: BenchmarkRole) => {
      let failure: string | null = null;
      const trackedAsk = async (question: string) => {
        try {
          return await ask(question);
        } catch (reason) {
          if (!failure) failure = reason instanceof Error && reason.message ? reason.message : 'The model could not answer.';
          throw reason;
        }
      };
      const before = useRoleBenchmarks.getState().results;
      await measure(role, trackedAsk, modelId);
      if (failure) {
        useRoleBenchmarks.setState({ results: before });
        throw new Error(failure);
      }
    };
    runRole('role')
      .then(() => runRole('coding'))
      .catch((reason) => {
        logIgnored('measure role benchmarks')(reason);
        if (!mounted.current) return;
        setError(reason instanceof Error && reason.message ? reason.message : 'Could not measure the roles. Try again.');
      });
  };

  return (
    <View style={styles.card} testID="role-benchmark">
      <Text style={styles.title} accessibilityRole="header">Pass rate by role</Text>
      {ROLES.map((role) => (
        <View key={role} style={styles.row} testID={`role-benchmark-${role}`}>
          <Text style={styles.label}>{ROLE_LABEL[role]}</Text>
          <Text style={styles.value} testID={`role-benchmark-${role}-rate`}>{passRateText(results[role])}</Text>
        </View>
      ))}
      {!!error && <Text style={styles.error} accessibilityRole="alert" testID="role-benchmark-error">{error}</Text>}
      <Button
        title={measuring ? 'Measuring…' : 'Measure roles'}
        variant="outline"
        disabled={measuring !== null}
        loading={measuring !== null}
        onPress={measureRoles}
        testID="role-benchmark-measure"
      />
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  card: { padding: SPACING.md, marginHorizontal: SPACING.md, marginBottom: SPACING.md, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3, color: colors.text },
  row: { flexDirection: 'row' as const, justifyContent: 'space-between' as const, gap: SPACING.sm },
  label: { ...TYPOGRAPHY.body, color: colors.text },
  value: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary },
  error: { ...TYPOGRAPHY.bodySmall, color: colors.error },
});

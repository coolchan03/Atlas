import React from 'react';
import { View, Text } from 'react-native';
import { useThemedStyles } from '../../theme/useThemedStyles';
import type { ThemeColors } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { Button } from '../../components/Button';
import { completeSmallTask } from '../../services/engines';
import type { Message } from '../../types';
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

  const ask = async (question: string): Promise<string> => {
    const message: Message = { id: `bench-${Date.now()}`, role: 'user', content: question, timestamp: Date.now() };
    return completeSmallTask([message], 'The model is busy with a chat answer. Measure again when it finishes.');
  };

  return (
    <View style={styles.card} testID="role-benchmark">
      <Text style={styles.title}>Pass rate by role</Text>
      {ROLES.map((role) => (
        <View key={role} style={styles.row} testID={`role-benchmark-${role}`}>
          <Text style={styles.label}>{ROLE_LABEL[role]}</Text>
          <Text style={styles.value} testID={`role-benchmark-${role}-rate`}>{passRateText(results[role])}</Text>
        </View>
      ))}
      <Button
        title={measuring ? 'Measuring' : 'Measure roles'}
        variant="outline"
        disabled={measuring !== null}
        onPress={() => {
          const modelId = (require('../../stores') as typeof import('../../stores')).useAppStore.getState().activeModelId;
          measure('role', ask, modelId).then(() => measure('coding', ask, modelId)).catch(logIgnored('measure role benchmarks'));
        }}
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
});

import React from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';

/** The Therapist's "second look at each reply" switch on the agent screen (nothing for any other agent) (kept apart so that screen stays within its size limits). */
export function SecondLookRow({ agentId, value, onChange }: { agentId: string | undefined; value: boolean; onChange: (on: boolean) => void }) {
  const { colors } = useTheme();
  if (agentId !== 'counselor') return null;
  return (
    <View style={styles.row}>
      <View style={styles.text}>
        <Text style={[styles.label, { color: colors.text }]}>Second look at each reply</Text>
        <Text style={[styles.hint, { color: colors.textSecondary }]}>After a longer reply, the AI checks it once more for blaming you, excusing hurtful behavior, or stating what someone else thought as a fact, and rewrites it if needed. Off = faster replies.</Text>
      </View>
      <Switch value={value} onValueChange={onChange} testID="agent-second-look" />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', marginTop: SPACING.md },
  text: { flex: 1, paddingRight: SPACING.md },
  label: { ...TYPOGRAPHY.label, marginBottom: SPACING.sm, textTransform: 'uppercase' },
  hint: { ...TYPOGRAPHY.bodySmall, marginBottom: SPACING.sm },
});

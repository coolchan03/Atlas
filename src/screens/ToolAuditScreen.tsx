import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { useToolAudit, type ToolAuditEntry } from '../services/tools/toolAudit';
import { EmptyState } from '../components/EmptyState';

const STATUS_LABEL: Record<ToolAuditEntry['status'], string> = {
  ok: 'ran',
  empty: 'ran, no result',
  error: 'failed',
  refused: 'refused',
};

/** Persisted tool calls on this phone, newest first. Session-only calls stay out of the global history. */
export const ToolAuditScreen: React.FC = () => {
  const { colors } = useTheme();
  const entries = useToolAudit((st) => st.entries);
  const visibleEntries = entries.filter((entry) => !entry.ephemeral);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']} testID="tool-audit-screen">
      <ScreenHeader title="Tool audit" />
      <ScrollView contentContainerStyle={styles.list}>
        {visibleEntries.length === 0 ? (
          <EmptyState icon="tool" title="No tool calls yet" body="Tool calls appear here after Atlantis uses one in a chat." testID="tool-audit-empty" />
        ) : visibleEntries.map((entry) => (
          <View key={entry.id} style={[styles.row, { borderColor: colors.border }]} testID={`tool-audit-${entry.id}`}>
            <Text style={[styles.title, { color: colors.text }]}>{entry.tool}</Text>
            <Text style={[styles.meta, { color: colors.textSecondary }]}>
              {`${STATUS_LABEL[entry.status]} · ${entry.risk} · ${new Date(entry.at).toLocaleString()} · ${entry.durationMs} ms`}
            </Text>
            {entry.inputSummary ? <Text style={[styles.body, { color: colors.text }]}>{entry.inputSummary}</Text> : null}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  list: { padding: SPACING.lg, gap: SPACING.sm },
  meta: { ...TYPOGRAPHY.meta },
  row: { borderWidth: 1, padding: SPACING.md, gap: SPACING.xs },
  title: { ...TYPOGRAPHY.h3 },
  body: { ...TYPOGRAPHY.body },
});

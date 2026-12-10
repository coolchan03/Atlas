import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { useToolAudit, todaysEntries, type ToolAuditEntry } from '../services/tools/toolAudit';

const STATUS_LABEL: Record<ToolAuditEntry['status'], string> = {
  ok: 'ran',
  empty: 'ran, no result',
  error: 'failed',
  refused: 'refused',
};

/** Every tool call on this phone, newest first. Refused calls are listed too. */
export const ToolAuditScreen: React.FC = () => {
  const { colors } = useTheme();
  const entries = useToolAudit((st) => st.entries);
  const today = todaysEntries(entries);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']} testID="tool-audit-screen">
      <ScreenHeader title="Tool audit" />
      <ScrollView contentContainerStyle={styles.list}>
        <View style={[styles.row, { borderColor: colors.border }]} testID="tool-audit-today">
          <Text style={[styles.title, { color: colors.text }]}>{`Today: ${today.length} ${today.length === 1 ? 'action' : 'actions'}`}</Text>
          {today.map((entry) => (
            <Text key={`today-${entry.id}`} style={[styles.meta, { color: colors.textSecondary }]} testID={`tool-audit-today-${entry.id}`}>
              {`${new Date(entry.at).toLocaleTimeString()}  ${entry.tool}  ${STATUS_LABEL[entry.status]}`}
            </Text>
          ))}
        </View>
        {entries.length === 0 ? (
          <Text style={[styles.meta, { color: colors.textSecondary }]} testID="tool-audit-empty">No tool calls yet.</Text>
        ) : entries.map((entry) => (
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

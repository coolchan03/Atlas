import React, { useSyncExternalStore } from 'react';
import { ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { agentActivity, ActivityEntry, ActivityStatus, formatActivity } from '../services/agentActivity';

/** The name the person sees for each tool. */
const LABEL: Record<string, string> = {
  browse_open: 'Opened a page',
  browse_read: 'Read a page',
  browse_click: 'Pressed a button',
  browse_type: 'Typed into a field',
  run_code: 'Ran code',
  check_page: 'Checked a page',
  scheduled_read: 'Read a page for a schedule',
};

const STATUS_TEXT: Record<ActivityStatus, string> = { done: 'Done', declined: 'You said no', failed: 'Failed' };

export const AgentActivityScreen: React.FC = () => {
  const { colors } = useTheme();
  const entries = useSyncExternalStore(agentActivity.subscribe, agentActivity.snapshot);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']} testID="agent-activity-screen">
      <ScreenHeader
        title="Agent activity"
        right={entries.length > 0 ? (
          <View style={styles.actions}>
            <TouchableOpacity onPress={() => Share.share({ title: 'Atlas agent activity', message: formatActivity(entries) })} accessibilityRole="button" accessibilityLabel="Export activity" testID="activity-export">
              <Text style={[styles.action, { color: colors.primary }]}>Export</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => agentActivity.clear()} accessibilityRole="button" accessibilityLabel="Clear activity" testID="activity-clear">
              <Text style={[styles.action, { color: colors.primary }]}>Clear</Text>
            </TouchableOpacity>
          </View>
        ) : undefined}
      />
      <Text style={[styles.description, { color: colors.textSecondary }]}>
        Every step the agent takes in the browser and the code playground, newest first. Text you type into a page is not shown.
      </Text>
      <ScrollView contentContainerStyle={styles.list}>
        {entries.length === 0 && (
          <Text style={[styles.description, { color: colors.textSecondary }]} testID="activity-empty">Nothing yet. When the agent opens a page or runs code, it shows here.</Text>
        )}
        {entries.map((e) => <ActivityRow key={e.id} entry={e} />)}
      </ScrollView>
    </SafeAreaView>
  );
};

const ActivityRow: React.FC<{ entry: ActivityEntry }> = ({ entry }) => {
  const { colors } = useTheme();
  const statusColor = entry.status === 'failed' ? colors.error : colors.textSecondary;
  return (
    <View style={[styles.row, { borderColor: colors.border }]} testID={`activity-row-${entry.id}`}>
      <View style={styles.rowTop}>
        <Text style={[styles.title, { color: colors.text }]}>{LABEL[entry.tool] ?? entry.tool}</Text>
        <Text style={[styles.meta, { color: statusColor }]} testID={`activity-status-${entry.id}`}>{STATUS_TEXT[entry.status]}</Text>
      </View>
      {entry.summary ? <Text style={[styles.description, { color: colors.text }]}>{entry.summary}</Text> : null}
      <Text style={[styles.meta, { color: colors.textSecondary }]} numberOfLines={3}>{entry.detail}</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>{new Date(entry.at).toLocaleTimeString()}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  description: { ...TYPOGRAPHY.bodySmall, paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm },
  list: { padding: SPACING.lg, gap: SPACING.sm },
  row: { borderWidth: 1, padding: SPACING.md, gap: SPACING.xs },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { ...TYPOGRAPHY.h3 },
  meta: { ...TYPOGRAPHY.meta },
  actions: { flexDirection: 'row', gap: SPACING.lg },
  action: { ...TYPOGRAPHY.bodySmall },
});

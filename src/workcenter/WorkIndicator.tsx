/**
 * Persistent Work indicator and task drawer (final candidate audit L33). It sits on Home and Chat when there is work
 * to see. One tap shows running, waiting, failed and finished tasks with See result, Open file, Resume, Stop and Retry.
 */
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { AppSheet } from '../components/AppSheet';
import { runWorkItemAction } from './actions';
import { useWorkOverview } from './useWorkOverview';
import { explainPendingApproval } from './approvals';
import type { WorkActionKind, WorkItem } from './types';

export interface WorkIndicatorProps {
  /** The chat on screen, whose own turn the chat already reports. */
  hideChatId?: string | null;
  /** Navigation callback from Home or Chat. It opens the requested screen after the drawer closes. */
  onNavigate?: (screen: string, params?: Record<string, unknown>) => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

interface TaskRowProps {
  item: WorkItem;
  busyKey: string | null;
  prefix: string;
  onAction: (item: WorkItem, kind: WorkActionKind) => void;
  onOpen: (screen: string) => void;
}

const TaskRow: React.FC<TaskRowProps> = ({ item, busyKey, prefix, onAction, onOpen }) => {
  const { colors } = useTheme();
  return (
    <View style={[styles.row, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`${prefix}-item-${item.id}`}>
      <Text style={[styles.name, { color: colors.text }]} numberOfLines={2}>{item.title}</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]} testID={`${prefix}-status-${item.id}`}>
        {item.statusLabel}{item.owner ? ` · ${item.owner}` : ''}
      </Text>
      {!!item.detail && <Text style={[styles.meta, { color: colors.textSecondary }]} numberOfLines={2}>{item.detail}</Text>}
      {!!item.artifact && (
        <Text style={[styles.meta, { color: colors.textSecondary }]} testID={`${prefix}-output-${item.id}`}>Output: {item.artifact}</Text>
      )}
      <View style={styles.actions}>
        {item.status === 'waiting_approval' && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`Review approval for ${item.title}`}
            testID={`${prefix}-item-${item.id}-approval`}
            onPress={() => onOpen('Approvals')}
            style={[styles.action, { borderColor: colors.border }]}
          >
            <Text style={[styles.meta, { color: colors.primary }]}>Review approval</Text>
          </TouchableOpacity>
        )}
        {item.actions.map((action) => {
          const key = `${item.id}-${action.kind}`;
          return (
            <TouchableOpacity
              key={action.kind}
              accessibilityRole="button"
              accessibilityLabel={`${action.label} ${item.title}`}
              testID={`${prefix}-item-${item.id}-${action.kind}`}
              disabled={busyKey !== null}
              onPress={() => onAction(item, action.kind)}
              style={[styles.action, { borderColor: colors.border }]}
            >
              <Text style={[styles.meta, { color: colors.primary }]}>{busyKey === key ? 'Working...' : action.label}</Text>
            </TouchableOpacity>
          );
        })}
        {!!item.artifact && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`Open file for ${item.title}`}
            testID={`${prefix}-item-${item.id}-open-file`}
            onPress={() => onOpen('Artifacts')}
            style={[styles.action, { borderColor: colors.border }]}
          >
            <Text style={[styles.meta, { color: colors.primary }]}>Open file</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`See result for ${item.title}`}
          testID={`${prefix}-item-${item.id}-see-result`}
          onPress={() => onOpen('WorkCenter')}
          style={[styles.action, { borderColor: colors.border }]}
        >
          <Text style={[styles.meta, { color: colors.primary }]}>See result</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

export const WorkIndicator: React.FC<WorkIndicatorProps> = ({ onNavigate, style, testID = 'work-indicator', hideChatId }) => {
  const { colors } = useTheme();
  const { items, pending, summary, visible } = useWorkOverview(hideChatId);
  const [open, setOpen] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  if (!visible) return null;

  const go = (screen: string) => {
    setOpen(false);
    setNote(null);
    onNavigate?.(screen);
  };

  const onAction = async (item: WorkItem, kind: WorkActionKind) => {
    setBusyKey(`${item.id}-${kind}`);
    setNote(null);
    try {
      const outcome = await runWorkItemAction(item, kind);
      if (outcome.note) setNote(outcome.note);
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'The action did not finish.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`Work: ${summary}. Open task list.`}
        testID={`${testID}-bar`}
        onPress={() => { setNote(null); setOpen(true); }}
        style={[styles.bar, { borderColor: colors.border, backgroundColor: colors.surface }, style]}
      >
        <Icon name="activity" size={16} color={colors.primary} />
        <Text style={[styles.barText, { color: colors.text }]} numberOfLines={1} testID={`${testID}-summary`}>{summary}</Text>
        <Icon name="chevron-down" size={16} color={colors.textSecondary} />
      </TouchableOpacity>
      <AppSheet visible={open} onClose={() => setOpen(false)} title="Work" enableDynamicSizing>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.drawer} testID={`${testID}-drawer`}>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>
            Tasks from chats, goals, teams, roles and this device. Open a result, or resume, stop or retry a task here.
          </Text>
          {!!note && <Text style={[styles.note, { color: colors.error }]} testID={`${testID}-note`}>{note}</Text>}
          {pending.length > 0 && (
            <View style={[styles.row, { borderColor: colors.warning ?? colors.border, backgroundColor: colors.surface }]} testID={`${testID}-pending`}>
              <Text style={[styles.name, { color: colors.text }]}>Needs your approval</Text>
              {pending.map((request) => {
                const explained = explainPendingApproval(request);
                return (
                  <Text key={request.id} style={[styles.meta, { color: colors.textSecondary }]} numberOfLines={2}>
                    {request.tool} · {explained.riskLabel}. {request.inputSummary ?? ''}
                  </Text>
                );
              })}
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Review approvals"
                testID={`${testID}-pending-open`}
                onPress={() => go('Approvals')}
                style={[styles.action, { borderColor: colors.border }]}
              >
                <Text style={[styles.meta, { color: colors.primary }]}>Review approvals</Text>
              </TouchableOpacity>
            </View>
          )}
          {items.length === 0 && pending.length === 0 && (
            <Text style={[styles.meta, { color: colors.textSecondary }]}>No tasks yet. Start a chat or an Agent Mode task and its progress appears here.</Text>
          )}
          {items.map((item) => (
            <TaskRow key={item.id} item={item} busyKey={busyKey} prefix={testID} onAction={(target, kind) => { void onAction(target, kind); }} onOpen={go} />
          ))}
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Open Work center"
            testID={`${testID}-open-work`}
            onPress={() => go('WorkCenter')}
            style={[styles.openWork, { borderColor: colors.border, backgroundColor: colors.surface }]}
          >
            <Text style={[styles.meta, { color: colors.primary }]}>Open Work center</Text>
            <Icon name="chevron-right" size={16} color={colors.primary} />
          </TouchableOpacity>
        </ScrollView>
      </AppSheet>
    </>
  );
};

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, minHeight: 48, marginBottom: SPACING.sm },
  barText: { ...TYPOGRAPHY.bodySmall, flex: 1 },
  scroll: { flexShrink: 1 },
  drawer: { paddingHorizontal: SPACING.md, paddingBottom: SPACING.lg, gap: SPACING.sm },
  row: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm, gap: SPACING.xs },
  name: { ...TYPOGRAPHY.bodySmall },
  meta: { ...TYPOGRAPHY.meta },
  note: { ...TYPOGRAPHY.bodySmall },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  action: { borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, minHeight: 48, justifyContent: 'center' },
  openWork: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, minHeight: 48 },
});

/** One task in the Work center: status, owner, checkpoint, phase progress, completion proof and controls (H07, H08, H32). */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { PhaseProgress } from './PhaseProgress';
import { workSourceLabel } from './aggregate';
import type { WorkActionKind, WorkItem } from './types';

interface WorkItemCardProps {
  item: WorkItem;
  busyKey: string | null;
  onAction: (item: WorkItem, kind: WorkActionKind) => void;
}

export const WorkItemCard: React.FC<WorkItemCardProps> = ({ item, busyKey, onAction }) => {
  const { colors } = useTheme();
  const tone = item.status === 'failed' || item.status === 'blocked' ? colors.error : item.status === 'done' ? colors.primary : colors.text;
  const missing = item.completion.missing;
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`work-item-${item.id}`}>
      <Text style={[styles.title, { color: colors.text }]}>{item.title}</Text>
      <View style={styles.row}>
        <Text style={[styles.meta, { color: colors.textSecondary }]}>{workSourceLabel(item.source)}</Text>
        <Text style={[styles.badge, { color: tone }]} testID={`work-status-${item.id}`}>{item.statusLabel}</Text>
      </View>
      {!!item.owner && <Text style={[styles.meta, { color: colors.textSecondary }]}>Owner: {item.owner}</Text>}
      {!!item.detail && <Text style={[styles.meta, { color: colors.textSecondary }]} testID={`work-detail-${item.id}`}>{item.detail}</Text>}
      <PhaseProgress report={item.progress} testID={`work-progress-${item.id}`} />
      {!!item.checkpoint && <Text style={[styles.meta, { color: colors.textMuted }]} testID={`work-checkpoint-${item.id}`}>{item.checkpoint}</Text>}
      <View style={[styles.proof, { borderColor: colors.border }]} testID={`work-completion-${item.id}`}>
        <Text style={[styles.meta, { color: colors.text }]} testID={`work-completion-status-${item.id}`}>{item.completion.statusLabel}</Text>
        <Text style={[styles.meta, { color: colors.textSecondary }]}>{item.completion.summary}</Text>
        {missing.length > 0 && item.status === 'done' && (
          <Text style={[styles.meta, { color: colors.error }]}>Missing proof: {missing.join(' ')}</Text>
        )}
        {!!item.completion.artifact && <Text style={[styles.meta, { color: colors.textSecondary }]}>Output: {item.completion.artifact}</Text>}
      </View>
      {item.evidence.slice(0, 3).map((line, index) => (
        <Text key={`${item.id}-evidence-${index}`} style={[styles.meta, { color: colors.textSecondary }]}>Evidence: {line}</Text>
      ))}
      {!!item.error && <Text style={[styles.meta, { color: colors.error }]}>Error: {item.error}</Text>}
      {item.actions.length > 0 && (
        <View style={styles.row}>
          {item.actions.map((action) => {
            const key = `${item.id}-${action.kind}`;
            return (
              <TouchableOpacity
                key={action.kind}
                testID={`work-action-${item.id}-${action.kind}`}
                accessibilityRole="button"
                accessibilityLabel={`${action.label} ${item.title}`}
                disabled={busyKey !== null}
                onPress={() => onAction(item, action.kind)}
                style={[styles.action, { borderColor: colors.border }]}
              >
                <Text style={[styles.meta, { color: colors.primary }]}>{busyKey === key ? 'Working...' : action.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, gap: SPACING.xs },
  title: { ...TYPOGRAPHY.h3 },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: SPACING.sm },
  badge: { ...TYPOGRAPHY.meta },
  meta: { ...TYPOGRAPHY.meta },
  proof: { borderWidth: 1, borderRadius: 6, padding: SPACING.sm, gap: 2 },
  action: { borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, minHeight: 36, justifyContent: 'center' },
});

/** One task in the Work center: status, owner, checkpoint, phase progress, completion proof and controls (H07, H08, H32). */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { PhaseProgress } from './PhaseProgress';
import { workSourceLabel } from './aggregate';
import type { WorkActionKind, WorkItem, WorkStatus } from './types';
import { useAgentStore, type Agent } from '../stores/agentStore';
import { AgentPortrait } from '../agents/AgentPortrait';
import { ShellyArt, type ShellyVariant } from '../assistant/ShellyArt';

interface WorkItemCardProps {
  item: WorkItem;
  busyKey: string | null;
  onAction: (item: WorkItem, kind: WorkActionKind) => void;
}

const STATUS_VARIANT: Record<WorkStatus, ShellyVariant> = {
  queued: 'planning',
  running: 'desk',
  waiting_approval: 'warning',
  paused: 'sleeping',
  blocked: 'warning',
  failed: 'alert',
  done: 'celebrate',
  stopped: 'warning',
};

/** Agents that own a work item: one id for a job, or the comma-separated member names of a team run. */
function ownerAgentsFor(item: WorkItem, agents: Agent[]): Agent[] {
  if (item.ownerAgentId) {
    const byId = agents.find((agent) => agent.id === item.ownerAgentId);
    if (byId) return [byId];
  }
  if (!item.owner) return [];
  const names = item.source === 'team' ? item.owner.split(',') : [item.owner];
  return names.flatMap((raw) => {
    const name = raw.trim().toLowerCase();
    if (!name) return [];
    const found = agents.find((agent) => agent.id.toLowerCase() === name || agent.name.toLowerCase() === name);
    return found ? [found] : [];
  });
}

const OwnerRow: React.FC<{ item: WorkItem; agents: Agent[]; variant: ShellyVariant }> = ({ item, agents, variant }) => {
  const { colors } = useTheme();
  if (!item.owner) return null;
  const shown = agents.slice(0, 3);
  const rest = agents.length - shown.length;
  return (
    <View style={styles.ownerRow} testID={`work-owner-${item.id}`}>
      {shown.length > 0 ? shown.map((agent, index) => (
        <AgentPortrait
          key={agent.id}
          agent={agent}
          size={28}
          decorative
          testID={`work-owner-art-${item.id}-${index}`}
        />
      )) : (
        <ShellyArt size={26} variant={variant} decorative testID={`work-owner-fallback-${item.id}`} />
      )}
      {rest > 0 ? <Text style={[styles.meta, { color: colors.textMuted }]}>+{rest}</Text> : null}
      <Text style={[styles.meta, styles.ownerText, { color: colors.textSecondary }]}>Owner: {item.owner}</Text>
    </View>
  );
};

export const WorkItemCard: React.FC<WorkItemCardProps> = ({ item, busyKey, onAction }) => {
  const { colors } = useTheme();
  const agents = useAgentStore((state) => state.agents);
  const variant = STATUS_VARIANT[item.status] ?? 'planning';
  const ownerAgents = ownerAgentsFor(item, agents);
  const tone = item.status === 'failed' || item.status === 'blocked' ? colors.error : item.status === 'done' ? colors.primary : colors.text;
  const missing = item.completion.missing;
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`work-item-${item.id}`}>
      <Text style={[styles.title, { color: colors.text }]}>{item.title}</Text>
      <View style={styles.row}>
        <ShellyArt size={22} variant={variant} decorative testID={`work-state-art-${item.id}`} />
        <Text style={[styles.meta, { color: colors.textSecondary }]}>{workSourceLabel(item.source)}</Text>
        <Text style={[styles.badge, { color: tone }]} testID={`work-status-${item.id}`}>{item.statusLabel}</Text>
      </View>
      <OwnerRow item={item} agents={ownerAgents} variant={variant} />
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
      {!!item.toolSteps?.length && (
        <View style={[styles.proof, { borderColor: colors.border }]} testID={`work-tool-steps-${item.id}`}>
          <Text style={[styles.meta, { color: colors.text }]}>Tool steps</Text>
          {item.toolSteps.slice(0, 8).map((line, index) => (
            <Text key={`${item.id}-tool-${index}`} style={[styles.meta, { color: colors.textSecondary }]} testID={`work-tool-step-${item.id}-${index}`}>{line}</Text>
          ))}
        </View>
      )}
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
  ownerRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: SPACING.xs },
  ownerText: { flexShrink: 1 },
  badge: { ...TYPOGRAPHY.meta },
  meta: { ...TYPOGRAPHY.meta },
  proof: { borderWidth: 1, borderRadius: 6, padding: SPACING.sm, gap: 2 },
  action: { borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, minHeight: 36, justifyContent: 'center' },
});

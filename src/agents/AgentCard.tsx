/**
 * One agent in the directory: portrait first, then name, role, purpose and capabilities. The raw system prompt is
 * never shown on the card. Actions are visible or under one clear row, and every action has a label (addendum A04,
 * C01).
 */
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SIZES, SPACING, TYPOGRAPHY, radius } from '../design/tokens';
import type { Agent } from '../stores/agentStore';
import { AVAILABLE_TOOLS } from '../services/tools/registry';
import { toolOfferedHere } from '../services/tools/shellTool';
import { agentCapabilities, capabilitySummary, type CapabilityGroup } from './agentDirectory';
import { agentCategoryLabel } from './agentArt';
import { AgentPortrait } from './AgentPortrait';

const Groups: React.FC<{ groups: CapabilityGroup[]; testID: string }> = ({ groups, testID }) => {
  const { colors } = useTheme();
  return (
    <View testID={testID}>
      {groups.map((g) => (
        <Text key={g.id} style={[styles.group, { color: colors.textSecondary }]}>
          <Text style={{ color: colors.text }}>{g.label}: </Text>{g.tools.map((t) => t.displayName).join(', ')}
        </Text>
      ))}
    </View>
  );
};

interface ActionProps {
  label: string;
  icon: string;
  onPress: () => void;
  testID: string;
  primary?: boolean;
}

const Action: React.FC<ActionProps> = ({ label, icon, onPress, testID, primary }) => {
  const { colors, shape } = useTheme();
  return (
    <Pressable testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed, focused }: any) => [styles.action, {
        backgroundColor: primary ? colors.primary : pressed ? colors.surfaceHover : colors.surface,
        borderColor: focused ? colors.borderFocus : primary ? colors.primary : colors.border,
        borderRadius: radius('md', shape.radius),
      }]}>
      <Icon name={icon} size={SIZES.icon.sm} color={primary ? colors.background : colors.primary} />
      <Text style={[styles.actionText, { color: primary ? colors.background : colors.primary }]}>{label}</Text>
    </Pressable>
  );
};

interface HeaderProps {
  agent: Agent;
  active: boolean;
  compact: boolean;
  onSetActive?: () => void;
  onToggleFavorite?: () => void;
}

const CardHeader: React.FC<HeaderProps> = ({ agent, active, compact, onSetActive, onToggleFavorite }) => {
  const { colors } = useTheme();
  const activeLabel = active ? 'Active' : 'Set active';
  const badgeColor = active ? colors.primary : colors.textSecondary;
  const badgeBorder = active ? colors.primary : colors.border;
  return (
    <View style={[styles.head, compact && styles.headCompact]}>
      <AgentPortrait agent={agent} size={compact ? 40 : 56} decorative testID={`agent-portrait-${agent.id}`} />
      <View style={styles.headText}>
        <View style={styles.nameRow}>
          <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>{agent.name}</Text>
          {onSetActive ? (
            <Pressable testID={`agent-active-${agent.id}`} onPress={onSetActive} accessibilityRole="button"
              accessibilityLabel={`${active ? 'Active agent' : 'Set active'}: ${agent.name}`}
              accessibilityState={{ selected: active }} style={styles.badgeHit}>
              <Text style={[styles.badgeText, { color: badgeColor, borderColor: badgeBorder }]}>{activeLabel}</Text>
            </Pressable>
          ) : active ? (
            <Text style={[styles.badgeText, { color: badgeColor, borderColor: badgeBorder }]}>Active</Text>
          ) : null}
        </View>
        <Text style={[styles.category, { color: colors.textMuted }]} testID={`agent-category-${agent.id}`}>{agentCategoryLabel(agent)}</Text>
        {agent.description ? <Text style={[styles.desc, { color: colors.textSecondary }]} numberOfLines={compact ? 1 : 2}>{agent.description}</Text> : null}
      </View>
      {onToggleFavorite ? (
        <Pressable testID={`agent-favorite-${agent.id}`} onPress={onToggleFavorite} accessibilityRole="button"
          accessibilityLabel={agent.favorite ? `Remove ${agent.name} from favorites` : `Add ${agent.name} to favorites`}
          hitSlop={8} style={styles.favorite}>
          <Icon name="star" size={SIZES.icon.sm} color={agent.favorite ? colors.primary : colors.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
};

interface ActionsProps {
  agentId: string;
  onChat: () => void;
  onSettings: () => void;
  onOpen?: () => void;
  onGiveTask?: () => void;
  onUseInTeam?: () => void;
}

const CardActions: React.FC<ActionsProps> = ({ agentId, onChat, onSettings, onOpen, onGiveTask, onUseInTeam }) => (
  <View style={styles.actions}>
    <Action testID={`agent-chat-${agentId}`} label="Chat" icon="message-circle" onPress={onChat} primary />
    {onGiveTask ? <Action testID={`agent-give-task-${agentId}`} label="Give task" icon="play" onPress={onGiveTask} /> : null}
    {onOpen ? <Action testID={`agent-open-${agentId}`} label="Open" icon="external-link" onPress={onOpen} /> : null}
    <Action testID={`agent-settings-${agentId}`} label="Edit" icon="sliders" onPress={onSettings} />
    {onUseInTeam ? <Action testID={`agent-team-${agentId}`} label="Use in team" icon="users" onPress={onUseInTeam} /> : null}
  </View>
);

export interface AgentCardProps {
  agent: Agent;
  active: boolean;
  compact?: boolean;
  onChat: () => void;
  onSettings: () => void;
  onOpen?: () => void;
  onGiveTask?: () => void;
  onSetActive?: () => void;
  onUseInTeam?: () => void;
  onToggleFavorite?: () => void;
}

export const AgentCard: React.FC<AgentCardProps> = ({
  agent, active, compact = false, onChat, onSettings, onOpen, onGiveTask, onSetActive, onUseInTeam, onToggleFavorite,
}) => {
  const { colors, shape } = useTheme();
  const [open, setOpen] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const view = useMemo(() => agentCapabilities(agent, AVAILABLE_TOOLS, { offered: toolOfferedHere }), [agent]);

  return (
    <View testID={`agent-card-${agent.id}`}
      style={[styles.card, compact && styles.cardCompact, {
        backgroundColor: colors.surface,
        borderColor: active ? colors.primary : colors.border,
        borderRadius: radius('lg', shape.radius),
      }]}>
      <CardHeader agent={agent} active={active} compact={compact} onSetActive={onSetActive} onToggleFavorite={onToggleFavorite} />

      <Pressable testID={`agent-caps-${agent.id}`} onPress={() => setOpen((v) => !v)} accessibilityRole="button"
        accessibilityLabel={open ? `Hide ${agent.name} capabilities` : `Show ${agent.name} capabilities`} accessibilityState={{ expanded: open }} style={styles.capsRow}>
        <Icon name="tool" size={SIZES.icon.sm} color={colors.textMuted} />
        <Text style={[styles.caps, { color: colors.textMuted }]} numberOfLines={1}>{capabilitySummary(view)}</Text>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={SIZES.icon.sm} color={colors.textMuted} />
      </Pressable>
      {open ? (
        <View style={styles.capsBody}>
          {view.shown.length ? <Groups groups={view.shown} testID={`agent-caps-shown-${agent.id}`} /> : null}
          {view.more.length ? (
            <Pressable testID={`agent-caps-more-${agent.id}`} onPress={() => setShowMore((v) => !v)} accessibilityRole="button" accessibilityLabel={showMore ? 'Hide what else it could use' : 'Show what else it could use'} accessibilityState={{ expanded: showMore }} style={styles.moreToggle}>
              <Text style={[styles.caps, { color: colors.primary }]}>{showMore ? 'Hide what else it could use' : 'More it could use'}</Text>
            </Pressable>
          ) : null}
          {showMore ? <Groups groups={view.more} testID={`agent-caps-more-list-${agent.id}`} /> : null}
          {showMore ? <Text style={[styles.group, { color: colors.textMuted }]}>Switch these on in the agent's settings.</Text> : null}
        </View>
      ) : null}

      <CardActions agentId={agent.id} onChat={onChat} onSettings={onSettings} onOpen={onOpen} onGiveTask={onGiveTask} onUseInTeam={onUseInTeam} />
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, padding: SPACING.md, gap: SPACING.xs },
  cardCompact: { padding: SPACING.sm },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.sm },
  headCompact: { alignItems: 'center' },
  headText: { flex: 1, gap: 2, minWidth: 0 },
  nameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: SPACING.xs },
  name: { ...TYPOGRAPHY.body, fontWeight: '400', flexShrink: 1 },
  badgeHit: { justifyContent: 'center', minHeight: SIZES.touchTarget, minWidth: SIZES.touchTarget, alignItems: 'center' },
  badgeText: { ...TYPOGRAPHY.labelSmall, borderWidth: 1, borderRadius: 10, paddingHorizontal: SPACING.sm, paddingVertical: 1 },
  category: { ...TYPOGRAPHY.meta },
  desc: { ...TYPOGRAPHY.bodySmall },
  favorite: { width: SIZES.touchTarget, height: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center' },
  capsRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, minHeight: SIZES.touchTarget },
  caps: { ...TYPOGRAPHY.bodySmall, flex: 1 },
  capsBody: { gap: SPACING.xs },
  group: { ...TYPOGRAPHY.bodySmall },
  moreToggle: { minHeight: SIZES.touchTarget, justifyContent: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, marginTop: SPACING.xs },
  action: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACING.xs, borderWidth: 1, paddingHorizontal: SPACING.sm, minHeight: SIZES.touchTarget, minWidth: SIZES.touchTarget },
  actionText: { ...TYPOGRAPHY.label },
});

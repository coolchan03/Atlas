/**
 * One agent in the directory: name, what it is for, what it can use, and two actions (chat with it, change its settings).
 * Capabilities open on request: what it uses first, then "More it could use" for manual discovery.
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

const Action: React.FC<{ label: string; icon: string; onPress: () => void; testID: string; primary?: boolean }> = ({ label, icon, onPress, testID, primary }) => {
  const { colors, shape } = useTheme();
  return (
    <Pressable testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed, focused }: any) => [styles.action, {
        backgroundColor: primary ? colors.primary : pressed ? colors.surfaceHover : 'transparent',
        borderColor: focused ? colors.borderFocus : primary ? colors.primary : colors.border,
        borderRadius: radius('md', shape.radius),
      }]}>
      <Icon name={icon} size={SIZES.icon.sm} color={primary ? colors.background : colors.primary} />
      <Text style={[styles.actionText, { color: primary ? colors.background : colors.primary }]}>{label}</Text>
    </Pressable>
  );
};

export const AgentCard: React.FC<{ agent: Agent; active: boolean; onChat: () => void; onSettings: () => void }> = ({ agent, active, onChat, onSettings }) => {
  const { colors, shape } = useTheme();
  const [open, setOpen] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const view = useMemo(() => agentCapabilities(agent, AVAILABLE_TOOLS, { offered: toolOfferedHere }), [agent]);
  return (
    <View testID={`agent-card-${agent.id}`} style={[styles.card, { backgroundColor: colors.surface, borderColor: active ? colors.primary : colors.border, borderRadius: radius('lg', shape.radius) }]}>
      <View style={styles.head}>
        <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>{agent.name}</Text>
        {active ? <Text style={[styles.badge, { color: colors.primary, borderColor: colors.primary }]}>Active</Text> : null}
      </View>
      {agent.description ? <Text style={[styles.desc, { color: colors.textSecondary }]} numberOfLines={2}>{agent.description}</Text> : null}
      <Pressable testID={`agent-caps-${agent.id}`} onPress={() => setOpen((v) => !v)} accessibilityRole="button"
        accessibilityLabel={open ? 'Hide capabilities' : 'Show capabilities'} accessibilityState={{ expanded: open }} style={styles.capsRow}>
        <Icon name="tool" size={SIZES.icon.sm} color={colors.textMuted} />
        <Text style={[styles.caps, { color: colors.textMuted }]} numberOfLines={1}>{capabilitySummary(view)}</Text>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={SIZES.icon.sm} color={colors.textMuted} />
      </Pressable>
      {open ? (
        <View style={styles.capsBody}>
          {view.shown.length ? <Groups groups={view.shown} testID={`agent-caps-shown-${agent.id}`} /> : null}
          {view.more.length ? (
            <Pressable testID={`agent-caps-more-${agent.id}`} onPress={() => setShowMore((v) => !v)} accessibilityRole="button" style={styles.moreToggle}>
              <Text style={[styles.caps, { color: colors.primary }]}>{showMore ? 'Hide what else it could use' : 'More it could use'}</Text>
            </Pressable>
          ) : null}
          {showMore ? <Groups groups={view.more} testID={`agent-caps-more-list-${agent.id}`} /> : null}
          {showMore ? <Text style={[styles.group, { color: colors.textMuted }]}>Switch these on in the agent's settings.</Text> : null}
        </View>
      ) : null}
      <View style={styles.actions}>
        <Action testID={`agent-chat-${agent.id}`} label="Chat" icon="message-circle" onPress={onChat} primary />
        <Action testID={`agent-settings-${agent.id}`} label="Settings" icon="sliders" onPress={onSettings} />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, padding: SPACING.md, gap: SPACING.xs },
  head: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  name: { ...TYPOGRAPHY.body, fontWeight: '600', flexShrink: 1 },
  badge: { ...TYPOGRAPHY.labelSmall, borderWidth: 1, borderRadius: 10, paddingHorizontal: SPACING.sm },
  desc: { ...TYPOGRAPHY.bodySmall },
  capsRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, minHeight: SIZES.pointerTarget },
  caps: { ...TYPOGRAPHY.bodySmall, flex: 1 },
  capsBody: { gap: SPACING.xs },
  group: { ...TYPOGRAPHY.bodySmall },
  moreToggle: { minHeight: SIZES.pointerTarget, justifyContent: 'center' },
  actions: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.xs },
  action: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, borderWidth: 1, paddingHorizontal: SPACING.md, minHeight: SIZES.touchTarget },
  actionText: { ...TYPOGRAPHY.label },
});

/**
 * Home assistant card (blueprint C03): the active assistant, its real current state, one line about what to do next
 * and the main ways to start work. The picture supports the name and status; the text still carries both.
 */
import { agentModeOffered } from '../platform/agentScope';
import React, { useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SIZES, SPACING, TYPOGRAPHY, radius } from '../design/tokens';
import { AgentStatusBadge } from '../components/AgentStatusBadge';
import { useAgentStore } from '../stores/agentStore';
import { agentActivity } from '../services/agentActivity';
import { SHELLY_NAME, type ShellyVariant } from './ShellyArt';
import { AgentPortrait } from '../agents/AgentPortrait';
import { agentPortraitVariant, type AgentPortraitLike } from '../agents/agentArt';

/** The picture for the active assistant, using the same resolver as the Agents gallery. */
export function assistantVariantFor(agent?: AgentPortraitLike | null): ShellyVariant {
  return agent ? agentPortraitVariant(agent) : 'mascot';
}

interface ActionProps {
  label: string;
  testID: string;
  onPress: () => void;
  primary?: boolean;
}

const Action: React.FC<ActionProps> = ({ label, testID, onPress, primary = false }) => {
  const { colors, shape } = useTheme();
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed, focused }: any) => [styles.action, {
        backgroundColor: primary ? colors.primary : pressed ? colors.surfaceHover : colors.surface,
        borderColor: focused ? colors.borderFocus : primary ? colors.primary : colors.border,
        borderRadius: radius('md', shape.radius),
      }]}
    >
      <Text style={[styles.actionText, { color: primary ? colors.background : colors.primary }]}>{label}</Text>
    </Pressable>
  );
};

export interface HomeAssistantCardProps {
  onChat: () => void;
  onAgent: () => void;
  onCode: () => void;
  onContinue?: () => void;
  continueLabel?: string;
}

export const HomeAssistantCard: React.FC<HomeAssistantCardProps> = ({ onChat, onAgent, onCode, onContinue, continueLabel }) => {
  const { colors, shape } = useTheme();
  const agents = useAgentStore((state) => state.agents);
  const activeAgentId = useAgentStore((state) => state.activeAgentId);
  const activeCalls = useSyncExternalStore(agentActivity.subscribe, agentActivity.activeSnapshot);
  const agent = activeAgentId ? agents.find((entry) => entry.id === activeAgentId) : undefined;
  const name = agent?.name ?? SHELLY_NAME;
  const portraitAgent = agent ?? { id: 'phone-assistant', name: SHELLY_NAME };
  const role = agent ? (agent.kind === 'pal' ? 'Active pal' : 'Active agent') : 'Your assistant';
  const summary = agent
    ? 'Give this agent your next task or open a new chat.'
    : 'Ask Shelly to answer, write, plan or use tools.';
  const working = activeCalls.length > 0;
  const statusDetail = working ? activeCalls[0].summary : undefined;
  const continueText = continueLabel ? `Continue: ${continueLabel}` : 'Continue last chat';
  return (
    <View
      testID="home-assistant-card"
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius('lg', shape.radius) }]}
    >
      <View style={styles.head}>
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel={`${name} portrait`}
          style={[styles.art, { backgroundColor: colors.surfaceLight, borderColor: colors.border, borderRadius: radius('md', shape.radius) }]}
        >
          <AgentPortrait agent={portraitAgent} size={56} decorative testID="home-assistant-art" />
        </View>
        <View style={styles.text}>
          <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>{name}</Text>
          <Text style={[styles.role, { color: colors.textMuted }]} numberOfLines={1}>{role}</Text>
          <AgentStatusBadge status={working ? 'working' : 'idle'} detail={statusDetail} compact testID="home-assistant-status" />
        </View>
      </View>
      <Text style={[styles.summary, { color: colors.textSecondary }]} numberOfLines={2}>{summary}</Text>
      <View style={styles.actions}>
        <Action label="New chat" testID="home-assistant-chat" onPress={onChat} primary />
        {agentModeOffered() ? <Action label="Agent task" testID="home-assistant-agent" onPress={onAgent} /> : null}
        <Action label="Code task" testID="home-assistant-code" onPress={onCode} />
        {onContinue ? <Action label={continueText} testID="home-assistant-continue" onPress={onContinue} /> : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    padding: SPACING.md,
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  art: {
    width: 64,
    height: 64,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  text: { flex: 1, gap: 2 },
  name: { ...TYPOGRAPHY.h3 },
  role: { ...TYPOGRAPHY.meta },
  summary: { ...TYPOGRAPHY.bodySmall },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  action: {
    minHeight: SIZES.touchTarget,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: { ...TYPOGRAPHY.label },
});

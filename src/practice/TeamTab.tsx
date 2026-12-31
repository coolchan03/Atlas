/** Chat with the business team: each role is its own agent and chat, with ready tasks. */
import React, { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useAgentStore } from '../stores/agentStore';
import { useChatStore } from '../stores/chatStore';
import { activeTextModelIdForChat } from '../chats/activeTextModel';
import { BUSINESS_ROLES, roleAgentName, rolePrompt, type BusinessRole } from './roles';

/** The role's agent, made the first time it is needed; the owner can edit it like any agent. */
function agentFor(role: BusinessRole): string {
  const store = useAgentStore.getState();
  const name = roleAgentName(role);
  return (store.agents.find((a) => a.name === name) ?? store.createAgent({
    name, description: role.does, systemPrompt: rolePrompt(role),
    enabledTools: ['practice_clients', 'calculator', 'web_search', 'read_attached_document', 'manage_document', ...(role.skills ? ['activate_skill', 'read_url'] : [])],
    skills: role.skills,
  })).id;
}

/** Goes back to the role's chat in this project, or starts one. Returns null when no model is chosen. */
export function roleChat(role: BusinessRole, projectId?: string): string | null {
  const model = activeTextModelIdForChat();
  if (!model) return null;
  const agentId = agentFor(role);
  const chats = useChatStore.getState();
  const before = chats.conversations.find((c) => c.agentId === agentId && c.projectId === projectId);
  const id = before?.id ?? chats.createConversation(model, `${role.name} chat`, projectId);
  if (!before) chats.setConversationAgent(id, agentId);
  chats.setActiveConversation(id);
  return id;
}

export const TeamTab: React.FC<{ projectId?: string }> = ({ projectId }) => {
  const styles = useThemedStyles(createStyles);
  const navigation = useNavigation<any>();
  const [note, setNote] = useState('');
  const agents = useAgentStore((s) => s.agents);
  const conversations = useChatStore((s) => s.conversations);
  /** Messages already in this role's chat for this business. */
  const said = (role: BusinessRole): number => {
    const agent = agents.find((a) => a.name === roleAgentName(role));
    return agent ? conversations.find((c) => c.agentId === agent.id && c.projectId === projectId)?.messages.length ?? 0 : 0;
  };
  const open = (role: BusinessRole, starter?: string) => {
    const conversationId = roleChat(role, projectId);
    if (!conversationId) { setNote('Choose or download a model first, under Models.'); return; }
    navigation.navigate('Chat', { conversationId, projectId, ...(starter ? { starter } : {}) });
  };
  return (
    <View style={styles.box} testID="team-tab">
      <Text style={styles.meta}>Each role keeps its own chat for this business. Pick a task or just talk.</Text>
      {note ? <Text style={styles.warn} testID="team-note">{note}</Text> : null}
      <View style={styles.grid}>
        {BUSINESS_ROLES.map((role) => (
          <View key={role.id} style={styles.card}>
            <Text style={styles.name}>{role.name}</Text>
            <Text style={styles.meta}>{role.does}</Text>
            <View style={styles.row}>
              <TouchableOpacity onPress={() => open(role)} accessibilityRole="button" accessibilityLabel={`Chat with ${role.name}`} style={[styles.chip, styles.chipOn]} testID={`team-chat-${role.id}`}>
                <Text style={styles.chipTextOn}>{said(role) ? `Continue (${said(role)})` : 'Chat'}</Text>
              </TouchableOpacity>
              {role.tasks.map(([label, ask]) => (
                <TouchableOpacity key={label} onPress={() => open(role, ask)} accessibilityRole="button" style={styles.chip} testID={`team-task-${role.id}-${label}`}>
                  <Text style={styles.chipText}>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        ))}
      </View>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  box: { gap: SPACING.sm },
  grid: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.sm },
  card: { flexGrow: 1, flexBasis: 280, padding: SPACING.md, gap: SPACING.xs, borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.surface },
  row: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  chip: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, borderRadius: 16, borderWidth: 1, borderColor: colors.border },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  chipTextOn: { ...TYPOGRAPHY.bodySmall, color: colors.background },
  name: { ...TYPOGRAPHY.body, color: colors.text },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  warn: { ...TYPOGRAPHY.meta, color: colors.error },
});

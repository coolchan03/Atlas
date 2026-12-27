import React, { useMemo, useState } from 'react';
import { Alert, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { TYPOGRAPHY, SPACING } from '../constants';
import { SIZES } from '../design/tokens';
import { AGENT_ROLE_COPY } from './agentDirectory';
import { useAgentModelFallbacks } from './agentModel';
import { isPal, useAgentStore, type Agent } from '../stores/agentStore';
import { useChatStore } from '../stores/chatStore';

/** One line per helper kind: agent, specialist, worker, team member, pal (audit AG17). */
export function AgentRoleHelp() {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.block} testID="agent-role-help">
      <Text style={styles.hint}>What you can create here: an Agent gets its own instructions, tools and skills. A Specialist is hidden from the chat picker and only answers questions from other agents. Pals are for conversation only. Workers and Team members are added inside a Team run and borrow an agent's instructions.</Text>
      {AGENT_ROLE_COPY.map((role) => (
        <Text key={role.id} style={styles.line}>{`${role.label}: ${role.hint}. ${role.detail}`}</Text>
      ))}
    </View>
  );
}

/** Shows why an agent's preferred model is not active (audit AG08). */
export function AgentModelFallbackNotice({ agentId }: { agentId?: string }) {
  const styles = useThemedStyles(createStyles);
  const message = useAgentModelFallbacks((state) => (agentId ? state.fallbacks[agentId] : undefined));
  if (!message) return null;
  return <Text style={styles.warning} testID="agent-model-fallback">{message}</Text>;
}

/** Make a working agent a Specialist: hidden from the chat picker, only consulted by other agents (audit AG17). */
export function SpecialistToggle({ value, onChange, visible = true }: { value: boolean; onChange: (value: boolean) => void; visible?: boolean }) {
  const styles = useThemedStyles(createStyles);
  if (!visible) return null;
  return (
    <View style={styles.switchRow}>
      <View style={styles.switchText}>
        <Text style={styles.cardTitle}>Specialist only</Text>
        <Text style={styles.hint}>Hide this agent from the chat picker. Other agents can ask it one question at a time, and you approve each request. Use this for experts such as the Accountant.</Text>
      </View>
      <Switch value={value} onValueChange={onChange} accessibilityLabel="Specialist only" testID="agent-specialist-toggle" />
    </View>
  );
}

interface DeleteProps { agent: Agent; onDeleted: () => void }

/** Safe delete with archive, reassign or default choices for chats that use the agent (audit AG16). */
export function DeleteAgentSection({ agent, onDeleted }: DeleteProps) {
  const styles = useThemedStyles(createStyles);
  const agents = useAgentStore((state) => state.agents);
  const conversations = useChatStore((state) => state.conversations);
  const affected = useMemo(() => conversations.filter((c) => c.agentId === agent.id).length, [conversations, agent.id]);
  const others = useMemo(() => agents.filter((a) => a.id !== agent.id && !isPal(a)), [agents, agent.id]);
  const [mode, setMode] = useState<'archive' | 'reassign' | 'default'>('archive');
  const [reassignTo, setReassignTo] = useState(others[0]?.id ?? '');
  const target = others.find((a) => a.id === reassignTo);
  const canDelete = mode !== 'reassign' || !!target;
  const notes = {
    archive: 'Old chats keep using a saved copy of this agent, so their personality does not change. The agent leaves the Agents list.',
    reassign: `Old chats move to ${target ? target.name : 'the chosen agent'}.`,
    default: 'Old chats stop using an agent and use the project or app default prompt.',
  };
  const confirm = () => {
    Alert.alert('Delete agent?', `${agent.name} leaves the Agents list. ${notes[mode]}`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => {
        useAgentStore.getState().deleteAgent(agent.id, mode === 'reassign' && target ? { mode: 'reassign', reassignTo: target.id } : { mode });
        onDeleted();
      } },
    ]);
  };
  return (
    <View style={styles.block} testID="agent-delete-section">
      <Text style={styles.label}>Delete agent</Text>
      <Text style={styles.hint}>{affected === 0 ? 'No chat uses this agent right now.' : `${affected} chat${affected === 1 ? '' : 's'} use this agent. Choose what happens to them:`}</Text>
      <View style={styles.pillRow}>
        {([['archive', 'Archive for old chats'], ['reassign', 'Move chats to another agent'], ['default', 'Use the default prompt']] as const)
          .filter(([id]) => id !== 'reassign' || others.length > 0)
          .map(([id, label]) => (
            <TouchableOpacity key={id} accessibilityRole="button" accessibilityState={{ selected: mode === id }} onPress={() => setMode(id)} style={[styles.pill, mode === id && styles.pillOn]}>
              <Text style={[styles.pillText, mode === id && styles.pillTextOn]}>{label}</Text>
            </TouchableOpacity>
          ))}
      </View>
      {mode === 'reassign' && (
        <View style={styles.pillRow}>
          {others.map((other) => (
            <TouchableOpacity key={other.id} accessibilityRole="button" accessibilityState={{ selected: reassignTo === other.id }} onPress={() => setReassignTo(other.id)} style={[styles.pill, reassignTo === other.id && styles.pillOn]}>
              <Text style={[styles.pillText, reassignTo === other.id && styles.pillTextOn]}>{other.name}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      <Text style={styles.hint}>{notes[mode]}</Text>
      <TouchableOpacity onPress={confirm} disabled={!canDelete} style={[styles.deleteButton, !canDelete && styles.disabled]} accessibilityRole="button" accessibilityLabel={`Delete agent ${agent.name}`}>
        <Text style={styles.deleteText}>Delete agent</Text>
      </TouchableOpacity>
    </View>
  );
}

const createStyles = (colors: ThemeColors, _shadows: ThemeShadows) => ({
  block: { marginTop: SPACING.md },
  label: { ...TYPOGRAPHY.label, color: colors.text, marginBottom: SPACING.sm, marginTop: SPACING.lg, textTransform: 'uppercase' as const },
  hint: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary, marginBottom: SPACING.sm },
  line: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary, marginBottom: 4 },
  warning: { ...TYPOGRAPHY.bodySmall, color: colors.warning, marginBottom: SPACING.sm, marginTop: SPACING.xs },
  cardTitle: { ...TYPOGRAPHY.body, color: colors.text },
  switchRow: { flexDirection: 'row' as const, alignItems: 'center' as const, marginTop: SPACING.md },
  switchText: { flex: 1, paddingRight: SPACING.md },
  pillRow: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.sm, marginBottom: SPACING.sm },
  pill: { borderWidth: 1, borderColor: colors.border, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 6, minHeight: SIZES.touchTarget, justifyContent: 'center' as const },
  pillOn: { borderColor: colors.primary, backgroundColor: colors.surface },
  pillText: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  pillTextOn: { color: colors.primary },
  deleteButton: { marginTop: SPACING.md, padding: SPACING.md, alignItems: 'center' as const },
  disabled: { opacity: 0.5 },
  deleteText: { ...TYPOGRAPHY.body, color: colors.error },
});

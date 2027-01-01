import React, { useEffect, useRef } from 'react';
import { Alert, View, Text, ScrollView, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useWideLayout } from '../hooks/useWideLayout';
import { useNavigation, useRoute } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { TYPOGRAPHY, SPACING } from '../constants';
import { SIZES } from '../design/tokens';
import { ScreenHeader } from '../components/ScreenHeader';
import { useTeamStore } from '../teams/store';
import { TEAM_PRESETS } from '../teams/presets';
import { MAX_MEMBER_STEPS } from '../teams/memberTurn';
import type { Team } from '../teams/types';
import { useAgentStore } from '../stores/agentStore';
import { useProjectStore } from '../stores/projectStore';
import { openTeamChat, teamForPreset } from '../teams/teamChat';
import { isTeamRunRunning } from '../teams/runner';
import { teamWorkingText } from './TeamRunningBar';
import { Button } from '../components/Button';

/** Teams: two or more agents that review each other's work in rounds. Start from a preset, or open a team to edit and run it. */
export const TeamsScreen: React.FC = () => {
  const wide = useWideLayout(1100);
  const navigation = useNavigation<any>();
  const route = useRoute<any>() as { params?: { agentId?: string; projectId?: string; shared?: string } };
  const projectId = route.params?.projectId;
  const projectName = useProjectStore((s) => s.projects.find((p) => p.id === projectId)?.name);
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const teams = useTeamStore((s) => s.teams);
  const createFromPreset = useTeamStore((s) => s.createFromPreset);
  const createBlank = useTeamStore((s) => s.createBlank);
  const saveTeam = useTeamStore((s) => s.saveTeam);
  const runs = useTeamStore((s) => s.runs);
  const agents = useAgentStore((s) => s.agents);
  const handledAgent = useRef<string | null>(null);

  const openTeam = (team: Team) => navigation.navigate('TeamDetail', { teamId: team.id });

  // "Use in team" opens an existing team with this agent, or makes a two-member team with it.
  useEffect(() => {
    const agentId = route.params?.agentId;
    if (!agentId || handledAgent.current === agentId) return;
    const agent = agents.find((a) => a.id === agentId);
    if (!agent) return;
    handledAgent.current = agentId;
    const existing = teams.find((team) => team.members.some((member) => member.agentId === agentId));
    if (existing) { navigation.navigate('TeamDetail', { teamId: existing.id }); return; }
    const created = createFromPreset('two-agent-review');
    if (!created) return;
    const [first, ...rest] = created.members;
    const team: Team = {
      ...created,
      name: `${agent.name} team`,
      members: first
        ? [{ ...first, name: agent.name, agentId: agent.id, rolePrompt: agent.systemPrompt || first.rolePrompt }, ...rest]
        : created.members,
    };
    saveTeam(team);
    navigation.navigate('TeamDetail', { teamId: team.id });
  }, [route.params?.agentId, agents, teams, createFromPreset, saveTeam, navigation]);

  const chatWith = (teamId: string) => {
    const opened = openTeamChat(teamId, projectId);
    if ('id' in opened) navigation.navigate('Chat', { conversationId: opened.id, ...(route.params?.shared ? { starter: route.params.shared } : {}) });
    else Alert.alert('No team chat here', opened.reason);
  };

  const addPreset = (presetId: string) => {
    const team = createFromPreset(presetId);
    if (team) openTeam(team);
  };
  const startFromPreset = (presetId: string) => {
    if (projectId || route.params?.shared) {
      const teamId = teamForPreset(presetId, projectId);
      if (teamId) chatWith(teamId);
      return;
    }
    // A second tap must not quietly make a twin: ask which the person meant.
    const have = useTeamStore.getState().teams.filter((t) => t.presetId === presetId);
    if (!have.length) { addPreset(presetId); return; }
    const last = have[have.length - 1];
    Alert.alert(`You already have "${last.name}"`, 'Open it, or make a second team from the same preset?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Make another', onPress: () => addPreset(presetId) },
      { text: 'Open it', onPress: () => openTeam(last) },
    ]);
  };

  const summary = (team: Team): string => {
    const run = runs[team.id];
    if (run?.running && isTeamRunRunning(team.id)) return `Running now: ${teamWorkingText(team, run).title}`;
    if (!run) return 'Not run yet';
    if (run.status === 'error') return `Stopped with an error: ${run.error ?? 'unknown'}`;
    return run.openFindings.length ? `${run.openFindings.length} open after ${run.rounds} round${run.rounds === 1 ? '' : 's'}` : 'No open findings';
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']} testID="teams-screen">
      <ScreenHeader title="Teams" />
      <ScrollView contentContainerStyle={[styles.content, wide.column]}>
        <Text style={styles.help}>
          A team is two or more agents that talk in rounds on a project. The first member writes. The others review and name
          each passage they question. Checks run first. Open points after the round limit come back to you.
        </Text>
        {!!projectName && <Text style={styles.help} testID="teams-for-project">{`Pick a team to chat with in ${projectName}.`}</Text>}
        {!!route.params?.shared && <Text style={styles.help} testID="teams-for-shared">Pick a team to discuss what you sent. It will be waiting in the message box.</Text>}

        <Button title="Make your own team" variant="outline" onPress={() => openTeam(createBlank())} testID="team-new-blank" />

        <Text style={styles.sectionTitle}>Your teams</Text>
        {teams.length === 0 && <Text style={styles.hint}>No teams yet. Make your own, or start from a preset below.</Text>}
        {teams.map((team) => (
          <TouchableOpacity key={team.id} testID={`team-${team.id}`} style={styles.card} onPress={() => openTeam(team)} activeOpacity={0.75} accessibilityRole="button" accessibilityLabel={`Open ${team.name}. ${summary(team)}`}>
            <View style={styles.cardText}>
              <Text style={styles.name}>{team.name}</Text>
              <Text style={styles.desc}>
                {team.members.length} members, {team.checks.length} checks, up to {team.roundLimit} rounds, {MAX_MEMBER_STEPS} tool steps per member turn
              </Text>
              <Text style={styles.meta} testID={`team-status-${team.id}`}>{summary(team)}</Text>
              <Text style={styles.meta}>Made {new Date(team.createdAt).toLocaleString()}</Text>
            </View>
            <TouchableOpacity testID={`team-chat-${team.id}`} onPress={() => chatWith(team.id)} accessibilityRole="button" accessibilityLabel={`Chat with ${team.name}`} style={styles.chatButton}>
              <Icon name="message-circle" size={18} color={colors.primary} />
            </TouchableOpacity>
          </TouchableOpacity>
        ))}

        <Text style={styles.sectionTitle}>Start from a preset</Text>
        {TEAM_PRESETS.map((preset) => (
          <TouchableOpacity key={preset.id} testID={`preset-${preset.id}`} style={styles.card} onPress={() => startFromPreset(preset.id)} activeOpacity={0.75} accessibilityRole="button" accessibilityLabel={`${preset.name}. ${preset.description}`}>
            <View style={styles.cardText}>
              <Text style={styles.name}>{preset.name}</Text>
              <Text style={styles.desc}>{preset.description}</Text>
            </View>
            <Icon name="plus" size={18} color={colors.primary} />
          </TouchableOpacity>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors, shadows: ThemeShadows) => ({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: SPACING.lg, paddingBottom: 120 },
  help: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary, marginBottom: SPACING.lg, lineHeight: 18 },
  sectionTitle: { ...TYPOGRAPHY.h3, color: colors.text, marginTop: SPACING.md, marginBottom: SPACING.sm },
  hint: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted, marginBottom: SPACING.sm },
  card: { flexDirection: 'row' as const, alignItems: 'center' as const, backgroundColor: colors.surface, borderRadius: 10, padding: SPACING.md, marginBottom: SPACING.md, ...shadows.small },
  cardText: { flex: 1 },
  chatButton: { width: SIZES.touchTarget, height: SIZES.touchTarget, alignItems: 'center' as const, justifyContent: 'center' as const },
  name: { ...TYPOGRAPHY.body, color: colors.text },
  desc: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary, marginTop: 2 },
  meta: { ...TYPOGRAPHY.metaSmall, color: colors.textMuted, marginTop: 4 },
});

import React, { useState } from 'react';
import { DraftTextInput } from '../components/DraftTextInput';
import { Alert, View, Text, ScrollView, Switch, TextInput, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useWideLayout } from '../hooks/useWideLayout';
import { useNavigation, useRoute } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { TYPOGRAPHY, SPACING } from '../constants';
import { SIZES } from '../design/tokens';
import { useProjectStore } from '../stores/projectStore';
import { generateId } from '../utils/generateId';
import { useTeamStore } from '../teams/store';
import type { Team, TeamCheck, TeamMember } from '../teams/types';
import { TeamRunPanel } from './TeamRunPanel';
import { MissingItemScreen } from '../components/MissingItemScreen';
import { ScreenHeader } from '../components/ScreenHeader';
import { NumericStepper } from '../components/NumericStepper';
import { TeamMemberPicker } from './TeamMemberPicker';
import { TeamRunningBar } from './TeamRunningBar';

const splitList = (text: string): string[] => text.split(',').map((s) => s.trim()).filter(Boolean);

/** Edit one team: its name, project, round limit, members, and checks. Changes save as you type. */
export const TeamDetailScreen: React.FC = () => {
  const wide = useWideLayout();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const teamId: string = route.params?.teamId;
  const team = useTeamStore((s) => s.teams.find((t) => t.id === teamId));
  const saveTeam = useTeamStore((s) => s.saveTeam);
  const cloneTeam = useTeamStore((s) => s.cloneTeam);
  const deleteTeam = useTeamStore((s) => s.deleteTeam);
  const projects = useProjectStore((s) => s.projects);
  const [phrase, setPhrase] = useState('');
  const run = useTeamStore((s) => s.runs[teamId]);

  if (!team) {
    return <MissingItemScreen title="Team" icon="users" heading="This team was deleted" body="Open Teams to pick another team or start one from a preset." />;
  }

  const update = (patch: Partial<Team>) => saveTeam({ ...team, ...patch });
  const updateMember = (id: string, patch: Partial<TeamMember>) =>
    update({ members: team.members.map((m) => (m.id === id ? { ...m, ...patch } : m)) });
  const updateCheck = (id: string, patch: Partial<TeamCheck>) =>
    update({ checks: team.checks.map((c) => (c.id === id ? ({ ...c, ...patch } as TeamCheck) : c)) });
  const removeCheck = (id: string) => update({ checks: team.checks.filter((c) => c.id !== id) });
  const moveUp = (at: number) => {
    const members = [...team.members];
    [members[at - 1], members[at]] = [members[at], members[at - 1]];
    update({ members });
  };
  const removeMember = (member: TeamMember) => {
    Alert.alert(`Remove ${member.name}?`, 'Their instructions are removed from this team.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => update({ members: team.members.filter((x) => x.id !== member.id) }) },
    ]);
  };

  const addPhraseCheck = () => {
    const p = phrase.trim();
    if (!p) return;
    update({ checks: [...team.checks, { id: generateId(), kind: 'phrase', name: `Phrase: ${p}`, phrase: p }] });
    setPhrase('');
  };

  const copy = () => {
    const next = cloneTeam(team.id);
    if (next) navigation.replace('TeamDetail', { teamId: next.id });
  };

  const remove = () => {
    Alert.alert('Delete this team?', `${team.name} and its saved run will be removed. This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { deleteTeam(team.id); navigation.goBack(); } },
    ]);
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']} testID="team-detail-screen">
      <ScreenHeader title={team.name || 'Team'} />
      <TeamRunningBar team={team} run={run} />
      <ScrollView contentContainerStyle={[styles.content, wide.column]} keyboardShouldPersistTaps="handled">
        <Text style={styles.label}>Name</Text>
        <TextInput accessibilityLabel="Team name" testID="team-name" style={styles.input} value={team.name} onChangeText={(name) => update({ name })} placeholderTextColor={colors.textMuted} />

        <Text style={styles.label}>Rounds (1 to 10)</Text>
        <NumericStepper editable label="Rounds, 1 to 10" testID="team-round-limit" value={team.roundLimit} min={1} max={10} step={1} onChange={(roundLimit) => update({ roundLimit })} />

        <Text style={styles.section}>How the team works</Text>
        <Text style={styles.hint} testID="team-take-turns">Take turns, one member at a time: the first member writes the first full answer. The others review it in turn, and the first member answers each finding and revises until the open points close or the rounds run out. Teams never run in parallel.</Text>

        <View style={styles.switchRow}>
          <View style={styles.switchText}>
            <Text style={styles.label}>Members may use tools that change things or go online</Text>
            <Text style={styles.hint}>Off by default. Turn it on only for a team you trust. It applies to each run's chat.</Text>
          </View>
          <Switch accessibilityLabel="Members may use tools that change things or go online" testID="team-tools-switch" value={!!team.memberToolsAllowed} onValueChange={(memberToolsAllowed) => update({ memberToolsAllowed })} />
        </View>

        <Text style={styles.label}>Project (saves the transcript here)</Text>
        <View style={styles.chips}>
          <TouchableOpacity testID="project-none" onPress={() => update({ projectId: undefined })} accessibilityRole="button" accessibilityState={{ selected: !team.projectId }} accessibilityLabel="No project" style={[styles.chip, !team.projectId && styles.chipOn]}>
            <Text style={[styles.chipText, !team.projectId && styles.chipTextOn]}>None</Text>
          </TouchableOpacity>
          {projects.map((p) => (
            <TouchableOpacity key={p.id} testID={`project-${p.id}`} onPress={() => update({ projectId: p.id })} accessibilityRole="button" accessibilityState={{ selected: team.projectId === p.id }} accessibilityLabel={`Project ${p.name}`} style={[styles.chip, team.projectId === p.id && styles.chipOn]}>
              <Text style={[styles.chipText, team.projectId === p.id && styles.chipTextOn]}>{p.name}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.section}>Members</Text>
        <Text style={styles.hint}>The first member writes the first full answer. The others review it in turn. Move a member up to change who writes first or who reviews first. A member with an agent uses that agent\'s prompt too.</Text>
        {team.members.map((m, i) => {
          return (
          <View key={m.id} style={styles.card}>
            <Text style={styles.meta}>{i === 0 ? 'Writes first' : `Reviewer ${i}`}{m.agentId ? ' · uses an agent' : ''}</Text>
            <TextInput accessibilityLabel="Member name" testID={`member-name-${m.id}`} style={styles.input} value={m.name} onChangeText={(name) => updateMember(m.id, { name })} />
            <TextInput accessibilityLabel="Member instructions"
              testID={`member-role-${m.id}`}
              style={[styles.input, styles.multi]}
              multiline
              value={m.rolePrompt}
              onChangeText={(rolePrompt) => updateMember(m.id, { rolePrompt })}
            />
            <Text style={styles.meta}>Tools: {m.tools.length ? m.tools.join(', ') : 'none'}</Text>
            <View style={styles.row}>
              {i > 0 && (
                <TouchableOpacity testID={`member-up-${m.id}`} onPress={() => moveUp(i)} accessibilityRole="button" accessibilityLabel={`Move ${m.name} earlier`} style={styles.actionBtn}>
                  <Icon name="arrow-up" size={16} color={colors.primary} />
                  <Text style={styles.actionText}>Earlier</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity testID={`member-remove-${m.id}`} onPress={() => removeMember(m)} accessibilityRole="button" accessibilityLabel={`Remove ${m.name}`} style={styles.actionBtn}>
                <Icon name="user-minus" size={16} color={colors.error} />
                <Text style={[styles.actionText, { color: colors.error }]}>Remove</Text>
              </TouchableOpacity>
            </View>
          </View>
          );
        })}
        <TeamMemberPicker members={team.members} onAdd={(member) => update({ members: [...team.members, member] })} />

        <Text style={styles.section}>Checks</Text>
        <Text style={styles.hint}>Checks run before any reviewer. Lists are comma separated.</Text>
        {team.checks.map((c) => (
          <View key={c.id} style={styles.card}>
            <View style={styles.row}>
              <Text style={[styles.name, styles.flex]}>{c.name}</Text>
              <TouchableOpacity testID={`check-remove-${c.id}`} onPress={() => removeCheck(c.id)} accessibilityRole="button" accessibilityLabel={`Remove check ${c.name}`} style={styles.iconBtn}>
                <Icon name="trash-2" size={18} color={colors.error} />
              </TouchableOpacity>
            </View>
            {c.kind === 'outline' && (
              <DraftTextInput testID={`check-items-${c.id}`} style={styles.input} value={c.items.join(', ')} placeholder="Outline points" placeholderTextColor={colors.textMuted} accessibilityLabel={`${c.name} outline points`} onChange={(t) => updateCheck(c.id, { items: splitList(t) })} />
            )}
            {c.kind === 'banned' && (
              <DraftTextInput testID={`check-items-${c.id}`} style={styles.input} value={c.words.join(', ')} placeholder="Words to flag" placeholderTextColor={colors.textMuted} accessibilityLabel={`${c.name} words to flag`} onChange={(t) => updateCheck(c.id, { words: splitList(t) })} />
            )}
            {c.kind === 'documents' && (
              <DraftTextInput testID={`check-items-${c.id}`} style={styles.input} value={c.required.join(', ')} placeholder="Document names" placeholderTextColor={colors.textMuted} accessibilityLabel={`${c.name} document names`} onChange={(t) => updateCheck(c.id, { required: splitList(t) })} />
            )}
            {c.kind === 'phrase' && (
              <TextInput testID={`check-items-${c.id}`} style={styles.input} value={c.phrase} placeholder="Phrase to find" placeholderTextColor={colors.textMuted} accessibilityLabel={`${c.name} phrase`} onChangeText={(phraseText) => updateCheck(c.id, { phrase: phraseText, name: `Phrase: ${phraseText}` })} />
            )}
          </View>
        ))}
        <View style={styles.row}>
          <TextInput testID="check-phrase" style={[styles.input, styles.flex]} value={phrase} onChangeText={setPhrase} placeholder="Add a phrase to find" placeholderTextColor={colors.textMuted} accessibilityLabel="New phrase to find" />
          <TouchableOpacity testID="check-add" onPress={addPhraseCheck} style={styles.addBtn} accessibilityRole="button" accessibilityLabel="Add phrase check">
            <Icon name="plus" size={18} color={colors.primary} />
          </TouchableOpacity>
        </View>

        <TeamRunPanel team={team} initialTask={route.params?.task} />

        <View style={styles.row}>
          <TouchableOpacity testID="team-clone" onPress={copy} style={styles.actionBtn} accessibilityRole="button" accessibilityLabel="Clone team">
            <Icon name="copy" size={16} color={colors.primary} />
            <Text style={styles.actionText}>Clone</Text>
          </TouchableOpacity>
          <TouchableOpacity testID="team-delete" onPress={remove} style={styles.actionBtn} accessibilityRole="button" accessibilityLabel="Delete team">
            <Icon name="trash-2" size={16} color={colors.error} />
            <Text style={[styles.actionText, { color: colors.error }]}>Delete team</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors, shadows: ThemeShadows) => ({
  switchRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.md },
  switchText: { flex: 1, gap: SPACING.xs },
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: SPACING.lg, paddingBottom: 120 },
  label: { ...TYPOGRAPHY.meta, color: colors.textSecondary, marginTop: SPACING.md, marginBottom: SPACING.xs },
  section: { ...TYPOGRAPHY.h2, color: colors.text, marginTop: SPACING.lg },
  hint: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted, marginBottom: SPACING.sm },
  input: { ...TYPOGRAPHY.body, color: colors.text, backgroundColor: colors.surface, borderRadius: 8, borderWidth: 1, borderColor: colors.border, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, marginBottom: SPACING.sm },
  multi: { minHeight: 90, textAlignVertical: 'top' as const },
  card: { backgroundColor: colors.surface, borderRadius: 10, padding: SPACING.md, marginBottom: SPACING.md, ...shadows.small },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm },
  flex: { flex: 1 },
  name: { ...TYPOGRAPHY.body, color: colors.text },
  meta: { ...TYPOGRAPHY.metaSmall, color: colors.textMuted, marginBottom: SPACING.xs },
  chips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.sm },
  chip: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, minHeight: SIZES.touchTarget, justifyContent: 'center' as const },
  chipOn: { borderColor: colors.primary },
  chipText: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  chipTextOn: { color: colors.primary },
  roleBtn: { alignSelf: 'flex-start' as const, marginBottom: SPACING.xs, paddingVertical: SPACING.xs, minHeight: SIZES.touchTarget, justifyContent: 'center' as const },
  addBtn: { padding: SPACING.sm, minWidth: SIZES.touchTarget, minHeight: SIZES.touchTarget, alignItems: 'center' as const, justifyContent: 'center' as const },
  iconBtn: { width: SIZES.touchTarget, height: SIZES.touchTarget, alignItems: 'center' as const, justifyContent: 'center' as const },
  actionBtn: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs, padding: SPACING.sm, minHeight: SIZES.touchTarget },
  actionText: { ...TYPOGRAPHY.body, color: colors.primary },
});

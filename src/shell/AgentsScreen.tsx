/**
 * Agents destination: the agent directory (UI/UX spec part 10). Atlas, the built-in emergency agent, has its own card at
 * the top that opens its workspace; the emergency shortcut stays one tap away. Every other agent gets a card with what it
 * is for, what it can use (more on request), and Chat / Settings. Cards sit in one column on a phone and two or three
 * on wider windows; the same screen serves the phone bar, the tablet rail and the desktop sidebar.
 */
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SIZES, SPACING, TYPOGRAPHY, radius, widthClassFor } from '../design/tokens';
import { useAgentStore } from '../stores/agentStore';
import { AgentCard } from '../agents/AgentCard';
import { atlasAgent, directorySections } from '../agents/agentDirectory';
import { ATLAS_AGENT_ID } from '../agents/atlasWorkspace';
import { DestinationList } from './DestinationList';
import { go, goTab, openEmergency } from './destinations';
import { isScreenShown } from '../platform/featureSupport';
import { useShellNav } from '../design/useShellNav';
import { tabTopEdges } from '../phone/tabTopEdges';

const columns = (width: number): number => {
  const cls = widthClassFor(width);
  if (cls === 'compact' || cls === 'medium') return 1;
  return cls === 'expanded' ? 2 : 3;
};

const AtlasCard: React.FC<{ description?: string; active: boolean; onAsk: () => void }> = ({ description, active, onAsk }) => {
  const { colors, shape } = useTheme();
  return (
    <View testID="atlas-agent-card" style={[styles.atlas, { backgroundColor: colors.surface, borderColor: colors.primary, borderRadius: radius('xl', shape.radius) }]}>
      <View style={styles.atlasHead}>
        <View style={[styles.atlasBadge, { borderColor: colors.primary }]}><Icon name="life-buoy" size={SIZES.icon.lg} color={colors.primary} /></View>
        <View style={styles.flex}>
          <Text style={[styles.atlasName, { color: colors.text }]}>Atlas{active ? ' · active' : ''}</Text>
          <Text style={[styles.atlasDesc, { color: colors.textSecondary }]}>{description || 'Offline emergency, survival and field identification helper'}. Works with no internet.</Text>
        </View>
      </View>
      <View style={styles.atlasActions}>
        <Pressable testID="atlas-open-workspace" onPress={() => go('AtlasHub')} accessibilityRole="button" accessibilityLabel="Open the Atlas workspace"
          style={[styles.btn, { backgroundColor: colors.primary, borderRadius: radius('md', shape.radius) }]}>
          <Text style={[styles.btnText, { color: colors.background }]}>Open workspace</Text>
        </Pressable>
        <Pressable testID="atlas-ask-agent" onPress={onAsk} accessibilityRole="button" accessibilityLabel="Ask Atlas"
          style={[styles.btn, styles.outline, { borderColor: colors.primary, borderRadius: radius('md', shape.radius) }]}>
          <Text style={[styles.btnText, { color: colors.primary }]}>Ask Atlas</Text>
        </Pressable>
      </View>
    </View>
  );
};

export const AgentsScreen: React.FC = () => {
  const { colors, shape } = useTheme();
  const shell = useShellNav();
  const { width } = useWindowDimensions();
  const cols = columns(width);
  const agents = useAgentStore((s) => s.agents);
  const activeAgentId = useAgentStore((s) => s.activeAgentId);
  const setActiveAgent = useAgentStore((s) => s.setActiveAgent);
  const [query, setQuery] = useState('');
  const sections = directorySections(agents, query);
  const atlas = atlasAgent(agents);
  const chatWith = (id: string) => { setActiveAgent(id); goTab('ChatsTab'); };

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={tabTopEdges(shell.kind)}>
      <ScrollView contentContainerStyle={styles.content} testID="agents-screen" keyboardShouldPersistTaps="handled">
        <View style={styles.titleRow}>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Agents</Text>
          <Pressable testID="agent-new" onPress={() => go('AgentEdit', {})} accessibilityRole="button" accessibilityLabel="New agent" style={styles.newBtn}>
            <Icon name="plus" size={SIZES.icon.md} color={colors.primary} />
            <Text style={[styles.btnText, { color: colors.primary }]}>New agent</Text>
          </Pressable>
        </View>

        {isScreenShown('Emergency') && <DestinationList items={[
          { id: 'emergency', title: 'Emergency', description: 'First aid and what to do now, offline', icon: 'alert-triangle', onPress: openEmergency, urgent: true },
        ]} />}

        {isScreenShown('AtlasHub') && <AtlasCard description={atlas?.description} active={activeAgentId === ATLAS_AGENT_ID} onAsk={() => chatWith(ATLAS_AGENT_ID)} />}

        <TextInput testID="agent-search" value={query} onChangeText={setQuery} placeholder="Find an agent" placeholderTextColor={colors.textMuted}
          accessibilityLabel="Find an agent" style={[styles.search, { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius('md', shape.radius) }]} />

        {sections.map((s) => (
          <View key={s.id} testID={`agents-section-${s.id}`} style={styles.section}>
            <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>{s.title}</Text>
            <Text style={[styles.hint, { color: colors.textMuted }]}>{s.hint}</Text>
            {s.agents.length === 0 ? <Text style={[styles.hint, { color: colors.textMuted }]}>None yet. Use New agent above.</Text> : null}
            <View style={styles.grid}>
              {s.agents.map((a) => (
                <View key={a.id} style={[styles.cell, { width: `${100 / cols}%` as any }]}>
                  <AgentCard agent={a} active={a.id === activeAgentId} onChat={() => chatWith(a.id)} onSettings={() => go('AgentEdit', { agentId: a.id })} />
                </View>
              ))}
            </View>
          </View>
        ))}
        {query.trim() && !sections.length ? <Text testID="agents-no-match" style={[styles.hint, { color: colors.textMuted }]}>No agent matches "{query.trim()}".</Text> : null}

        <DestinationList heading="Working together" items={[
          { id: 'activity', title: 'Agent activity', description: 'What your agents did and are doing', icon: 'activity', onPress: () => go('AgentActivity') },
          { id: 'teams', title: 'Teams', description: 'Two or more agents review each other in rounds', icon: 'users', onPress: () => go('Teams') },
          { id: 'new-pal', title: 'New pal', description: 'A character to talk or role-play with', icon: 'smile', onPress: () => go('AgentEdit', { kind: 'pal' }) },
        ]} />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1 },
  content: { padding: SPACING.lg, paddingBottom: SPACING.xxl, width: '100%', maxWidth: 1400, alignSelf: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: SPACING.lg },
  title: { ...TYPOGRAPHY.h1 },
  newBtn: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, minHeight: SIZES.touchTarget, paddingHorizontal: SPACING.sm },
  atlas: { borderWidth: 1, padding: SPACING.lg, gap: SPACING.md, marginBottom: SPACING.lg },
  atlasHead: { flexDirection: 'row', gap: SPACING.md, alignItems: 'center' },
  atlasBadge: { width: 48, height: 48, borderRadius: 24, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  atlasName: { ...TYPOGRAPHY.h3 },
  atlasDesc: { ...TYPOGRAPHY.bodySmall, marginTop: 2 },
  atlasActions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  btn: { minHeight: SIZES.touchTarget, paddingHorizontal: SPACING.lg, alignItems: 'center', justifyContent: 'center' },
  outline: { borderWidth: 1 },
  btnText: { ...TYPOGRAPHY.label },
  search: { borderWidth: 1, minHeight: SIZES.touchTarget, paddingHorizontal: SPACING.md, marginBottom: SPACING.lg, ...TYPOGRAPHY.body },
  section: { marginBottom: SPACING.lg },
  sectionTitle: { ...TYPOGRAPHY.h3 },
  hint: { ...TYPOGRAPHY.bodySmall, marginBottom: SPACING.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -SPACING.xs },
  cell: { padding: SPACING.xs },
});

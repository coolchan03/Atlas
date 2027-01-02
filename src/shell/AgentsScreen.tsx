/**
 * Agents destination: a gallery of helper identities (blueprint addendum A04-A05, C01, U03). Atlas keeps its own
 * emergency card. The gallery has search, role filters, favorites, a portrait or compact view, and clear actions.
 */
import { agentModeOffered } from '../platform/agentScope';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SIZES, SPACING, TYPOGRAPHY, radius, widthClassFor } from '../design/tokens';
import { useAgentStore } from '../stores/agentStore';
import type { Agent } from '../stores/agentStore';
import { AgentCard } from '../agents/AgentCard';
import { AgentPortrait } from '../agents/AgentPortrait';
import { atlasAgent, directorySections, AGENT_FILTERS, filterDirectoryAgents, type AgentFilterId } from '../agents/agentDirectory';
import { ATLAS_AGENT_ID } from '../agents/atlasWorkspace';
import { DestinationList } from './DestinationList';
import { go, goTab, openEmergency } from './destinations';
import { menuScreenReady, useNavigationAvailability } from '../navigation/navigateGuarded';
import { useShellNav } from '../design/useShellNav';
import { tabTopEdges } from '../phone/tabTopEdges';
import { startAgentChat } from '../chats/startAgentChat';
import { activeTextModelIdForChat } from '../chats/activeTextModel';
import { useChatStore } from '../stores/chatStore';
import { AppTopHeader } from '../components/AppTopHeader';
import { AgentCleanupCard } from './AgentCleanupCard';

const ATLAS_FALLBACK = { id: ATLAS_AGENT_ID, name: 'Atlas' };
type AgentView = 'portrait' | 'compact';

const columns = (width: number): number => {
  const cls = widthClassFor(width);
  if (cls === 'compact' || cls === 'medium') return 1;
  return cls === 'expanded' ? 2 : 3;
};

const AtlasCard: React.FC<{ agent: Agent | undefined; active: boolean; onAsk: () => void }> = ({ agent, active, onAsk }) => {
  const { colors, shape } = useTheme();
  return (
    <View testID="atlas-agent-card" style={[styles.atlas, { backgroundColor: colors.surface, borderColor: colors.primary, borderRadius: radius('xl', shape.radius) }]}>
      <View style={styles.atlasHead}>
        <AgentPortrait agent={agent ?? ATLAS_FALLBACK} size={56} decorative testID="atlas-portrait" />
        <View style={styles.flex}>
          <Text style={[styles.atlasName, { color: colors.text }]}>Atlas{active ? ' · active' : ''}</Text>
          <Text style={[styles.atlasDesc, { color: colors.textSecondary }]}>{agent?.description || 'Offline emergency, survival and field identification helper'}. Works with no internet.</Text>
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

const FilterRow: React.FC<{ agents: Agent[]; filter: AgentFilterId; onPick: (id: AgentFilterId) => void }> = ({ agents, filter, onPick }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.filters} testID="agent-filters">
      {AGENT_FILTERS.map((entry) => {
        const on = entry.id === filter;
        const count = filterDirectoryAgents(agents, '', entry.id).length;
        return (
          <Pressable key={entry.id} testID={`agent-filter-${entry.id}`} onPress={() => onPick(entry.id)}
            accessibilityRole="button" accessibilityLabel={`${entry.label}, ${count}`} accessibilityState={{ selected: on }}
            style={[styles.filter, { borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.surface : colors.background }]}>
            <Text style={[styles.filterText, { color: on ? colors.primary : colors.textSecondary }]}>{entry.label} {count}</Text>
          </Pressable>
        );
      })}
    </View>
  );
};

const ViewToggle: React.FC<{ view: AgentView; onPick: (view: AgentView) => void }> = ({ view, onPick }) => {
  const { colors } = useTheme();
  const choices: Array<{ id: AgentView; label: string; icon: string }> = [
    { id: 'portrait', label: 'Portrait', icon: 'grid' },
    { id: 'compact', label: 'Compact', icon: 'list' },
  ];
  return (
    <View style={styles.viewToggle} testID="agent-view-toggle">
      {choices.map((choice) => {
        const on = choice.id === view;
        return (
          <Pressable key={choice.id} testID={`agent-view-${choice.id}`} onPress={() => onPick(choice.id)}
            accessibilityRole="button" accessibilityLabel={`${choice.label} view`} accessibilityState={{ selected: on }}
            style={[styles.viewBtn, { borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.surface : colors.background }]}>
            <Icon name={choice.icon} size={SIZES.icon.sm} color={on ? colors.primary : colors.textMuted} />
            <Text style={[styles.viewText, { color: on ? colors.primary : colors.textSecondary }]}>{choice.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
};

export const AgentsScreen: React.FC<{ embedded?: boolean; headerAccessory?: React.ReactElement }> = ({ embedded = false, headerAccessory }) => {
  const { colors, shape } = useTheme();
  useNavigationAvailability();
  const shell = useShellNav();
  const window = useWindowDimensions();
  // The box this directory has, which in a side pane is much narrower than the window.
  const [box, setBox] = useState<number | null>(null);
  const width = box ?? window.width;
  const agents = useAgentStore((s) => s.agents);
  const activeAgentId = useAgentStore((s) => s.activeAgentId);
  const setActiveAgent = useAgentStore((s) => s.setActiveAgent);
  const updateAgent = useAgentStore((s) => s.updateAgent);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<AgentFilterId>('all');
  const [view, setView] = useState<AgentView>('portrait');
  const sections = directorySections(agents, query, filter);
  const atlas = atlasAgent(agents);
  const cols = view === 'compact' ? 1 : columns(width);
  const phoneEmbedded = embedded && shell.kind === 'phone';

  // A chat with this agent: create the chat now, attach the agent to it and open it. Going to the chat list lost the choice.
  const chatWith = (id: string) => {
    setActiveAgent(id);
    const model = activeTextModelIdForChat();
    if (!model) { goTab('ChatsTab'); return; }
    const chats = useChatStore.getState();
    const chatId = chats.createConversation(model, undefined, undefined);
    chats.setConversationAgent(chatId, id);
    go('Chat', { conversationId: chatId });
  };
  const giveTask = (id: string) => {
    setActiveAgent(id);
    const chatId = startAgentChat(undefined, undefined, id);
    if (chatId) go('Chat', { conversationId: chatId });
    else goTab('ChatsTab');
  };
  const toggleActive = (id: string) => setActiveAgent(activeAgentId === id ? null : id);
  const toggleFavorite = (agent: Agent) => updateAgent(agent.id, { favorite: !agent.favorite });
  const editAgent = (id: string) => go('AgentEdit', { agentId: id });

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={embedded ? [] : tabTopEdges(shell.kind)}>
      {phoneEmbedded && <AppTopHeader title="Agents" actions={headerAccessory} testID="agents-top-header" />}
      <ScrollView contentContainerStyle={styles.content} testID="agents-screen" keyboardShouldPersistTaps="handled" onLayout={(e) => { const w = e.nativeEvent.layout.width; if (w > 0) setBox(w); }}>
        <View style={[styles.titleRow, phoneEmbedded && styles.titleRowEmbedded]}>
          {!phoneEmbedded && <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Agents</Text>}
          <View style={styles.headActions}>
            {!phoneEmbedded && headerAccessory}
            <Pressable testID="agent-new" onPress={() => go('AgentEdit', {})} accessibilityRole="button" accessibilityLabel="New agent" style={styles.newBtn}>
              <Icon name="plus" size={SIZES.icon.md} color={colors.primary} />
              <Text style={[styles.btnText, { color: colors.primary }]}>New agent</Text>
            </Pressable>
          </View>
        </View>

        {menuScreenReady('Emergency') && <DestinationList items={[
          { id: 'emergency', title: 'Emergency', description: 'First aid and what to do now, offline', icon: 'alert-triangle', onPress: openEmergency, urgent: true },
        ]} />}

        {menuScreenReady('AtlasHub') && <AtlasCard agent={atlas} active={activeAgentId === ATLAS_AGENT_ID} onAsk={() => chatWith(ATLAS_AGENT_ID)} />}
        <AgentCleanupCard />

        <View style={styles.searchRow}>
          <TextInput testID="agent-search" value={query} onChangeText={setQuery} placeholder="Find an agent" placeholderTextColor={colors.textMuted}
            accessibilityLabel="Find an agent" autoCorrect={false} returnKeyType="search"
            style={[styles.search, { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius('md', shape.radius) }]} />
          {query.length > 0 && (
            <Pressable testID="agent-search-clear" onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel="Clear agent search" style={styles.searchClear}>
              <Icon name="x" size={SIZES.icon.sm} color={colors.textMuted} />
            </Pressable>
          )}
        </View>
        <FilterRow agents={agents} filter={filter} onPick={setFilter} />
        <ViewToggle view={view} onPick={setView} />

        {sections.map((s) => (
          <View key={s.id} testID={`agents-section-${s.id}`} style={styles.section}>
            <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>{s.title}</Text>
            <Text style={[styles.hint, { color: colors.textMuted }]}>{s.hint}</Text>
            <View style={styles.grid}>
              {s.agents.map((a) => (
                <View key={a.id} style={[styles.cell, { width: `${100 / cols}%` as any }]}>
                  <AgentCard agent={a} active={a.id === activeAgentId} compact={view === 'compact'}
                    onChat={() => chatWith(a.id)} onSettings={() => editAgent(a.id)} onOpen={() => editAgent(a.id)}
                    onGiveTask={agentModeOffered() ? () => giveTask(a.id) : undefined} onSetActive={() => toggleActive(a.id)}
                    onUseInTeam={() => go('Teams', { agentId: a.id })} onToggleFavorite={() => toggleFavorite(a)} />
                </View>
              ))}
            </View>
          </View>
        ))}
        {!sections.length && (
          <Text accessibilityLiveRegion="polite" testID={query.trim() ? 'agents-no-match' : 'agents-filter-empty'} style={[styles.hint, { color: colors.textMuted }]}>{query.trim() ? `No agent matches "${query.trim()}".` : 'No agents in this filter yet.'}
          </Text>
        )}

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
  titleRowEmbedded: { justifyContent: 'flex-end' },
  title: { ...TYPOGRAPHY.h1 },
  headActions: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  newBtn: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, minHeight: SIZES.touchTarget, paddingHorizontal: SPACING.sm },
  atlas: { borderWidth: 1, padding: SPACING.lg, gap: SPACING.md, marginBottom: SPACING.lg },
  atlasHead: { flexDirection: 'row', gap: SPACING.md, alignItems: 'center' },
  atlasName: { ...TYPOGRAPHY.h3 },
  atlasDesc: { ...TYPOGRAPHY.bodySmall, marginTop: 2 },
  atlasActions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  btn: { minHeight: SIZES.touchTarget, paddingHorizontal: SPACING.lg, alignItems: 'center', justifyContent: 'center' },
  outline: { borderWidth: 1 },
  btnText: { ...TYPOGRAPHY.label },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, marginBottom: SPACING.sm },
  search: { flex: 1, borderWidth: 1, minHeight: SIZES.touchTarget, paddingHorizontal: SPACING.md, ...TYPOGRAPHY.body },
  searchClear: { minWidth: SIZES.touchTarget, minHeight: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center' },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs, marginBottom: SPACING.sm },
  filter: { borderWidth: 1, minHeight: SIZES.touchTarget, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, justifyContent: 'center' },
  filterText: { ...TYPOGRAPHY.bodySmall },
  viewToggle: { flexDirection: 'row', gap: SPACING.xs, marginBottom: SPACING.lg },
  viewBtn: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, borderWidth: 1, minHeight: SIZES.touchTarget, paddingHorizontal: SPACING.sm, justifyContent: 'center' },
  viewText: { ...TYPOGRAPHY.bodySmall },
  section: { marginBottom: SPACING.lg },
  sectionTitle: { ...TYPOGRAPHY.h3 },
  hint: { ...TYPOGRAPHY.bodySmall, marginBottom: SPACING.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -SPACING.xs },
  cell: { padding: SPACING.xs },
});

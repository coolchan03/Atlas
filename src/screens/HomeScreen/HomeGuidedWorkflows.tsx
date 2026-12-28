/**
 * Home host for the guided starter list (HOME-03, audit H29). The prerequisite state comes from the real stores:
 * the available text model, the projects and the available agents. A switched-off tool does not block a workflow:
 * Start opens a new chat with the starter text in the message box and that workflow's tools added for the chat only.
 * Nothing is sent by itself. "Set up" opens the screen that fixes the first missing model, project or agent.
 */
import React, { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme';
import { SIZES, SPACING, TYPOGRAPHY } from '../../design/tokens';
import { GuidedWorkflowsCard } from '../../components/GuidedWorkflowsCard';
import {
  workflowChatParams, workflowReadiness, type GuidedWorkflow, type GuidedWorkflowState,
} from '../../design/guidedWorkflows';
import { useAppStore } from '../../stores/appStore';
import { useChatStore } from '../../stores/chatStore';
import { useProjectStore } from '../../stores/projectStore';
import { useAgentStore, isHiddenAgent, isPal } from '../../stores/agentStore';
import { useRemoteServerStore } from '../../stores/remoteServerStore';
import { toolsForConversation } from '../../services/tools/chatTools';
import type { Agent } from '../../stores/agentStore';
import { useHomeStarters } from './homeStarterPrefs';
import { HomeStartersSeeAll } from './HomeStartersSeeAll';

export interface GuidedWorkflowNav {
  navigate: (screen: string, params?: object) => void;
}

/** The plain facts the store hooks supply, so the prerequisite state can be tested without stores. */
export interface GuidedWorkflowHostFacts {
  tools: readonly string[];
  localModelCount: number;
  remoteModelCount: number;
  activeTextModelId: string | null;
  activeRemoteTextModelId: string | null;
  projects: ReadonlyArray<{ githubRepo?: string }>;
  agents: readonly Pick<Agent, 'id' | 'kind' | 'hidden'>[];
}

/** The GuidedWorkflowState a person sees on Home, from real app facts. A model counts when it is downloaded or selected. */
export function guidedWorkflowHostState(facts: GuidedWorkflowHostFacts): GuidedWorkflowState {
  return {
    tools: [...facts.tools],
    hasModel: facts.localModelCount > 0 || facts.remoteModelCount > 0
      || !!facts.activeTextModelId || !!facts.activeRemoteTextModelId,
    hasProject: facts.projects.length > 0,
    hasGithubProject: facts.projects.some((project) => !!project.githubRepo),
    agents: facts.agents.filter((agent) => !isHiddenAgent(agent) && !isPal(agent)).length,
  };
}

export type GuidedFixScreen = 'ModelsTab' | 'ProjectsTab' | 'AgentsTab';

const FIX_SCREEN: Record<string, GuidedFixScreen> = {
  model: 'ModelsTab',
  project: 'ProjectsTab',
  agents: 'AgentsTab',
};

/** The screen that fixes the first unmet prerequisite of a workflow, or null when nothing is missing. */
export function guidedWorkflowFixDestination(workflow: GuidedWorkflow, state: GuidedWorkflowState): GuidedFixScreen | null {
  const missing = workflow.prerequisites.find((item) => !item.ok(state));
  return (missing && FIX_SCREEN[missing.id]) || null;
}

export const HomeGuidedWorkflows: React.FC<{ navigation: GuidedWorkflowNav }> = ({ navigation }) => {
  const { colors } = useTheme();
  const settings = useAppStore((s) => s.settings);
  const downloadedModels = useAppStore((s) => s.downloadedModels);
  const activeModelId = useAppStore((s) => s.activeModelId);
  const conversations = useChatStore((s) => s.conversations);
  const activeConversationId = useChatStore((s) => s.activeConversationId);
  const servers = useRemoteServerStore((s) => s.servers);
  const discoveredModels = useRemoteServerStore((s) => s.discoveredModels);
  const activeRemoteTextModelId = useRemoteServerStore((s) => s.activeRemoteTextModelId);
  const projects = useProjectStore((s) => s.projects);
  const agents = useAgentStore((s) => s.agents);
  const favorites = useHomeStarters((s) => s.favorites);
  const recents = useHomeStarters((s) => s.recents);
  const toggleFavorite = useHomeStarters((s) => s.toggleFavorite);
  const recordRecent = useHomeStarters((s) => s.recordRecent);
  const [seeAllOpen, setSeeAllOpen] = useState(false);
  // A start or fix from the See all sheet runs after the sheet has fully closed (iOS cannot navigate under a modal).
  const pendingAfterSheetRef = useRef<(() => void) | null>(null);

  const activeConversation = conversations.find((conversation) => conversation.id === activeConversationId) ?? null;
  const remoteModelCount = servers.reduce((count, server) => count + (discoveredModels[server.id]?.length ?? 0), 0);
  const state = guidedWorkflowHostState({
    tools: toolsForConversation(activeConversation, settings?.enabledTools ?? []),
    localModelCount: downloadedModels.length,
    remoteModelCount,
    activeTextModelId: activeModelId ?? null,
    activeRemoteTextModelId: activeRemoteTextModelId ?? null,
    projects,
    agents,
  });

  const runOrQueue = (action: () => void) => {
    if (seeAllOpen) {
      pendingAfterSheetRef.current = action;
      setSeeAllOpen(false);
    } else {
      action();
    }
  };

  const start = (workflow: GuidedWorkflow) => {
    if (!workflowReadiness(workflow, state).ready) return;
    recordRecent(workflow.id);
    runOrQueue(() => navigation.navigate('Chat', workflowChatParams(workflow)));
  };

  const fix = (workflow: GuidedWorkflow) => {
    const destination = guidedWorkflowFixDestination(workflow, state);
    if (destination === 'ModelsTab') runOrQueue(() => navigation.navigate('ModelsTab', { initialTab: 'text' }));
    else if (destination === 'ProjectsTab') runOrQueue(() => navigation.navigate('ProjectsTab'));
    else if (destination === 'AgentsTab') runOrQueue(() => navigation.navigate('AgentsTab'));
  };

  const onSheetClosed = () => {
    const action = pendingAfterSheetRef.current;
    pendingAfterSheetRef.current = null;
    action?.();
  };

  return (
    <View testID="home-guided-workflows-section" style={styles.section}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>Guided workflows</Text>
        <Pressable
          testID="home-starters-see-all"
          accessibilityRole="button"
          accessibilityLabel="See all starters: search, favorites and recent"
          onPress={() => setSeeAllOpen(true)}
          style={({ pressed }: any) => [styles.seeAllButton, pressed && { backgroundColor: colors.surfaceHover }]}
        >
          <Text style={[styles.seeAllText, { color: colors.primary }]}>See all</Text>
        </Pressable>
      </View>
      <GuidedWorkflowsCard
        state={state}
        onStart={start}
        onFixPrerequisites={fix}
        testID="home-guided-workflows"
      />
      <HomeStartersSeeAll
        visible={seeAllOpen}
        onClose={() => setSeeAllOpen(false)}
        onClosed={onSheetClosed}
        state={state}
        favorites={favorites}
        recents={recents}
        onToggleFavorite={(workflow) => toggleFavorite(workflow.id)}
        onStart={start}
        onFixPrerequisites={fix}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  section: { marginBottom: SPACING.lg },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: SPACING.sm },
  heading: { ...TYPOGRAPHY.h2, flex: 1 },
  seeAllButton: {
    minHeight: SIZES.touchTarget, minWidth: 48, paddingHorizontal: SPACING.sm,
    alignItems: 'center', justifyContent: 'center',
  },
  seeAllText: { ...TYPOGRAPHY.bodySmall },
});

/**
 * Home host for the guided example workflows (audit H29). The prerequisite state comes from the real stores:
 * the tools a chat would get, the available text model, the projects and the available agents. Start opens a
 * new chat with the starter text in the message box to edit; nothing is sent by itself. "Set it up" opens the
 * screen that fixes the first missing prerequisite of that workflow.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { radius } from '../../design/tokens';
import { GuidedWorkflowsCard } from '../../components/GuidedWorkflowsCard';
import {
  workflowReadiness, type GuidedWorkflow, type GuidedWorkflowState,
} from '../../design/guidedWorkflows';
import { useAppStore } from '../../stores/appStore';
import { useChatStore } from '../../stores/chatStore';
import { useProjectStore } from '../../stores/projectStore';
import { useAgentStore, isHiddenAgent, isPal } from '../../stores/agentStore';
import { useRemoteServerStore } from '../../stores/remoteServerStore';
import { toolsForConversation } from '../../services/tools/chatTools';
import type { Agent } from '../../stores/agentStore';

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

export type GuidedFixScreen = 'ModelsTab' | 'ProjectsTab' | 'Tools' | 'AgentsTab';

const FIX_SCREEN: Record<string, GuidedFixScreen> = {
  model: 'ModelsTab',
  project: 'ProjectsTab',
  tools: 'Tools',
  agents: 'AgentsTab',
};

/** The screen that fixes the first unmet prerequisite of a workflow, in the prerequisite's own order. */
export function guidedWorkflowFixDestination(workflow: GuidedWorkflow, state: GuidedWorkflowState): GuidedFixScreen {
  const missing = workflow.prerequisites.find((item) => !item.ok(state));
  return (missing && FIX_SCREEN[missing.id]) || 'Tools';
}

export const HomeGuidedWorkflows: React.FC<{ navigation: GuidedWorkflowNav }> = ({ navigation }) => {
  const { colors, shape } = useTheme();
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

  const start = (workflow: GuidedWorkflow) => {
    if (!workflowReadiness(workflow, state).ready) return;
    navigation.navigate('Chat', { starter: workflow.starter });
  };

  const fix = (workflow: GuidedWorkflow) => {
    const destination = guidedWorkflowFixDestination(workflow, state);
    if (destination === 'ModelsTab') navigation.navigate('ModelsTab', { initialTab: 'text' });
    else if (destination === 'ProjectsTab') navigation.navigate('ProjectsTab');
    else if (destination === 'AgentsTab') navigation.navigate('AgentsTab');
    else navigation.navigate('Tools');
  };

  return (
    <View
      testID="home-guided-workflows-section"
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius('lg', shape.radius) }]}
    >
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.textSecondary }]}>Guided workflows</Text>
      <Text style={[styles.hint, { color: colors.textSecondary }]}>
        Tested starting points. Pick one to open a new chat with the first message filled in. You can edit it before you send.
      </Text>
      <View style={styles.list}>
        <GuidedWorkflowsCard state={state} onStart={start} onFixPrerequisites={fix} testID="home-guided-workflows" />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, marginBottom: SPACING.md, padding: SPACING.md },
  heading: { ...TYPOGRAPHY.label, textTransform: 'uppercase' },
  hint: { ...TYPOGRAPHY.bodySmall, marginTop: SPACING.xs },
  list: { marginTop: SPACING.md },
});

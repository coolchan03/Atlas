/**
 * Phone layouts (spec part 4) rendered at phone size: the bar's More page follows Easy Mode, Tools is a page with search,
 * Projects and Agents do not repeat each other, and the chat header keeps one control with the rest in a bottom sheet.
 */
import React from 'react';
import { Text, TouchableOpacity } from 'react-native';
import { fireEvent, render, within } from '@testing-library/react-native';
import { NavigationContainer } from '@react-navigation/native';
import { resetStores } from '../../utils/testHelpers';
import { planShell } from '../../../src/design/shell';
import { useAppStore } from '../../../src/stores';
import { useAgentStore } from '../../../src/stores/agentStore';
import { registerSlot, SLOTS } from '../../../src/bootstrap/slotRegistry';

const mockShell = { width: 390, easyMode: false };
jest.mock('../../../src/design/useShell', () => ({
  useShell: () => jest.requireActual('../../../src/design/shell')
    .planShell({ width: mockShell.width, height: 844, target: 'android', easyMode: mockShell.easyMode }),
}));
const mockGo = jest.fn();
jest.mock('../../../src/utils/navigationRef', () => ({ navigationRef: { isReady: () => true, navigate: (...a: unknown[]) => mockGo(...a) } }));
jest.mock('react-native-spotlight-tour', () => ({ AttachStep: ({ children }: any) => children, useSpotlightTour: () => ({ start: jest.fn() }) }));
jest.mock('../../../src/components', () => ({ ...jest.requireActual('../../../src/components'), ModelSelectorModal: () => null }));
const mockMounts = { projects: 0 };
jest.mock('../../../src/screens/ProjectsScreen', () => {
  const { Text: T, View } = require('react-native');
  const { useEffect } = require('react');
  return { ProjectsScreen: ({ headerAccessory }: any) => {
    useEffect(() => { mockMounts.projects += 1; }, []);
    return <View><T>projects-list</T>{headerAccessory}</View>;
  } };
});

import { MoreScreen } from '../../../src/shell/MoreScreen';
import { AgentsScreen } from '../../../src/shell/AgentsScreen';
import '../../../src/widgets/host/builtin';
import { DocumentsHubScreen } from '../../../src/phone/DocumentsHubScreen';
import { WorkspaceScreen, workspaceMode } from '../../../src/screens/WorkspaceScreen';
import { ToolsTabScreen } from '../../../src/phone/ToolsTabScreen';
import { ChatHeader } from '../../../src/screens/ChatScreen/ChatScreenComponents';

const inNav = (el: React.ReactElement) => render(<NavigationContainer>{el}</NavigationContainer>);

beforeEach(() => { resetStores(); mockGo.mockClear(); mockShell.width = 390; mockShell.easyMode = false; });

it('the phone plan is a bottom bar with Chats, Projects, Agents, Tools and More', () => {
  const plan = planShell({ width: 390, height: 844, target: 'android' });
  expect(plan.nav).toBe('bottom');
  expect(plan.destinations).toEqual(['chats', 'projects', 'agents', 'tools', 'more']);
});

describe('More', () => {
  it('lists what is off the bar, with the emergency shortcut first', () => {
    const view = inNav(<MoreScreen />);
    const places = view.getByTestId('more-places');
    expect(within(places).getByText('Home')).toBeTruthy();
    expect(within(places).getByText('Documents & data')).toBeTruthy();
    expect(within(places).queryByText('Projects')).toBeNull();
    expect(within(places).queryByText('Agents')).toBeNull();
    expect(view.getByTestId('dest-emergency')).toBeTruthy();
    fireEvent.press(view.getByTestId('dest-models'));
    expect(mockGo).toHaveBeenCalledWith('Main', { screen: 'ModelsTab' });
  });

  it('in Easy Mode it still reaches Projects, Agents and Tools', () => {
    mockShell.easyMode = true;
    useAppStore.getState().updateSettings({ appearance: { ...(useAppStore.getState().settings.appearance ?? {}), layoutMode: 'focus' } as any });
    const view = inNav(<MoreScreen />);
    const places = view.getByTestId('more-places');
    expect(within(places).getByText('Projects')).toBeTruthy();
    expect(within(places).getByText('Agents')).toBeTruthy();
    expect(within(places).getByText('Tools library')).toBeTruthy();
    expect(within(places).queryByText('Home')).toBeNull();
    fireEvent.press(view.getByTestId('dest-tools'));
    expect(mockGo).toHaveBeenCalledWith('Main', { screen: 'ToolsTab' });
  });
});

describe('Tools', () => {
  it('the tab shows the shared Tools library, with no second phone catalog', () => {
    const view = inNav(<ToolsTabScreen />);
    expect(view.getByTestId('tools-library')).toBeTruthy();
    expect(view.queryByTestId('tools-hub')).toBeNull();
  });
});

describe('Documents', () => {
  it('opens each project\'s documents', () => {
    const { useProjectStore } = require('../../../src/stores/projectStore');
    const p = useProjectStore.getState().createProject({ name: 'Taxes 2026', description: '', systemPrompt: '' });
    const view = inNav(<DocumentsHubScreen />);
    fireEvent.press(view.getByText('Taxes 2026'));
    expect(mockGo).toHaveBeenCalledWith('KnowledgeBase', { projectId: p.id });
  });
});

describe('Projects and Agents on a phone', () => {
  it('the Projects tab is projects only when Agents has its own tab, with extras behind one button', () => {
    const view = inNav(<WorkspaceScreen />);
    expect(view.getByTestId('workspace-phone')).toBeTruthy();
    expect(view.queryByTestId('workspace-agents')).toBeNull();
    expect(view.queryByTestId('workspace-artifacts')).toBeNull();
    fireEvent.press(view.getByTestId('workspace-more'));
    expect(view.getByTestId('phone-action-artifacts')).toBeTruthy();
    expect(view.getByTestId('phone-action-organize')).toBeTruthy();
  });

  it('in Easy Mode (no Agents tab) the Projects page keeps the Projects / Agents switch', () => {
    mockShell.easyMode = true;
    const view = inNav(<WorkspaceScreen />);
    expect(view.queryByTestId('workspace-phone')).toBeNull();
    expect(view.getByTestId('workspace-agents')).toBeTruthy();
  });

  it('folding or unfolding keeps the same Projects list mounted', () => {
    mockMounts.projects = 0;
    const view = inNav(<WorkspaceScreen />);
    expect(view.getByTestId('workspace-phone')).toBeTruthy();
    mockShell.width = 884; // unfolded: rail, Projects / Agents switch
    view.rerender(<NavigationContainer><WorkspaceScreen /></NavigationContainer>);
    expect(view.queryByTestId('workspace-phone')).toBeNull();
    expect(view.getByTestId('workspace-agents')).toBeTruthy();
    fireEvent.press(view.getByTestId('workspace-agents'));
    fireEvent.press(view.getByTestId('workspace-projects'));
    mockShell.width = 390; // folded again
    view.rerender(<NavigationContainer><WorkspaceScreen /></NavigationContainer>);
    expect(view.getByTestId('workspace-phone')).toBeTruthy();
    expect(mockMounts.projects).toBe(1);
  });

  it('workspaceMode picks one layout per window and keeps Projects shown outside the Agents tab', () => {
    expect(workspaceMode(true, true, 'agents')).toMatchObject({ projectsOnly: true, twoPane: false, tabs: false, showProjects: true, showAgents: false });
    expect(workspaceMode(false, true, 'projects')).toMatchObject({ twoPane: true, showProjects: true, showAgents: true });
    expect(workspaceMode(false, false, 'agents')).toMatchObject({ tabs: true, showProjects: false, showAgents: true });
  });

  it('labels workspace tabs and gives them 48 dp touch targets', () => {
    mockShell.width = 884;
    const view = inNav(<WorkspaceScreen />);
    const tab = view.getByTestId('workspace-projects');
    expect(tab.props.accessibilityRole).toBe('tab');
    expect(tab.props.accessibilityLabel).toBe('Projects');
    expect(tab.props.accessibilityState.selected).toBe(true);
    const style = Array.isArray(tab.props.style) ? Object.assign({}, ...tab.props.style.filter(Boolean)) : tab.props.style;
    expect(style.minHeight).toBeGreaterThanOrEqual(48);
  });

  it('Agents is the directory: Atlas first, then the agents to pick from', () => {
    const view = inNav(<AgentsScreen />);
    expect(view.getByTestId('atlas-agent-card')).toBeTruthy();
    const first = useAgentStore.getState().agents.find((a) => !a.id.startsWith('pal'))!;
    expect(view.getAllByText(new RegExp(first.name)).length).toBeGreaterThan(0);
    fireEvent.press(view.getByTestId('dest-emergency'));
    expect(mockGo).toHaveBeenCalledWith('Emergency', undefined);
  });
});

describe('Chat header on a phone', () => {
  const styles = new Proxy({}, { get: () => ({}) }) as any;
  const colors = { text: '#fff', textMuted: '#777', textSecondary: '#aaa', primary: '#0af', success: '#2b5' } as any;
  const header = (props: Partial<React.ComponentProps<typeof ChatHeader>> = {}) => (
    <ChatHeader styles={styles} colors={colors} activeConversation={{ id: 'c1', title: 'Trip' }} activeProject={null}
      navigation={{ goBack: jest.fn() }} onOpenModels={jest.fn()} setShowSettingsPanel={jest.fn()} setShowProjectSelector={jest.fn()}
      modelRuntimeLabel="Qwen 3B" {...props} />
  );

  it('keeps one actions button and the call; find, options and settings are in a sheet', () => {
    registerSlot(SLOTS.chatInputModeToggle, () => <TouchableOpacity testID="chat-voice-mode-button"><Text>Call</Text></TouchableOpacity>);
    const onSearch = jest.fn();
    const onSettings = jest.fn();
    const view = render(header({ onOpenSearch: onSearch, onOpenChatOptions: jest.fn(), setShowSettingsPanel: onSettings }));
    const actions = view.getByTestId('chat-header-actions');
    expect(within(actions).getByTestId('chat-voice-mode-button')).toBeTruthy();
    expect(view.queryByTestId('chat-search-open')).toBeNull();
    expect(view.queryByTestId('chat-settings-icon')).toBeNull();
    fireEvent.press(view.getByTestId('chat-phone-actions'));
    fireEvent.press(view.getByTestId('phone-action-search'));
    expect(onSearch).toHaveBeenCalled();
    fireEvent.press(view.getByTestId('chat-phone-actions'));
    expect(view.getByTestId('phone-action-options')).toBeTruthy();
    fireEvent.press(view.getByTestId('phone-action-settings'));
    expect(onSettings).toHaveBeenCalledWith(true);
  });

  it('a private chat has no options row, and names the agent with the model', () => {
    const agent = useAgentStore.getState().agents[0];
    useAgentStore.getState().setActiveAgent(agent.id);
    const view = render(header({ activeConversation: { id: 'c2', title: 'x', isPrivate: true }, onOpenChatOptions: jest.fn() }));
    expect(view.getByTestId('model-loaded-indicator').props.children).toBe(`${agent.name} · Qwen 3B`);
    fireEvent.press(view.getByTestId('chat-phone-actions'));
    expect(view.queryByTestId('phone-action-options')).toBeNull();
  });

  it('a wide window keeps the row of header buttons', () => {
    mockShell.width = 900;
    const view = render(header({ onOpenSearch: jest.fn() }));
    expect(view.getByTestId('chat-search-open')).toBeTruthy();
    expect(view.getByTestId('chat-settings-icon')).toBeTruthy();
    expect(view.queryByTestId('chat-phone-actions')).toBeNull();
  });
});

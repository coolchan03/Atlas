/**
 * Agent editor: unsaved-changes guard and preferred model picker (local and remote).
 */
import React from 'react';
import { Alert } from 'react-native';
import { render, fireEvent } from '@testing-library/react-native';

const mockAgents: Record<string, any> = {};
const mockUpdateAgent = jest.fn();
const mockCreateAgent = jest.fn((agent: any) => ({ ...agent, id: 'new-agent-id' }));
const mockSetActiveAgent = jest.fn();
const mockAgentState: any = {
  activeAgentId: null,
  getAgent: (id: string) => (id ? mockAgents[id] : undefined),
  createAgent: mockCreateAgent,
  updateAgent: mockUpdateAgent,
  setActiveAgent: mockSetActiveAgent,
};

const mockAppState: any = {
  themeMode: 'light',
  settings: {
    appearance: undefined,
    enabledTools: ['search_knowledge_base'],
    temperature: 0.7,
    topP: 0.95,
    maxTokens: 512,
    repeatPenalty: 1.1,
    contextLength: 2048,
  },
  downloadedModels: [{ id: 'local-1', name: 'Local Llama' }],
  activeModelId: 'local-1',
};
const mockRemoteState: { servers: any[]; discoveredModels: Record<string, any[]> } = {
  servers: [],
  discoveredModels: {},
};

let mockParams: any = {};
let mockBeforeRemoveListener: ((event: any) => void) | null = null;
const mockNavigation = {
  goBack: jest.fn(),
  dispatch: jest.fn(),
  navigate: jest.fn(),
  setOptions: jest.fn(),
  addListener: jest.fn((event: string, listener: any) => {
    if (event === 'beforeRemove') mockBeforeRemoveListener = listener;
    return jest.fn();
  }),
};

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation,
  useRoute: () => ({ params: mockParams }),
  useFocusEffect: jest.fn(),
  useIsFocused: () => true,
}));

jest.mock('../../../src/stores/appStore', () => {
  const useAppStore: any = (selector: any) => (selector ? selector(mockAppState) : mockAppState);
  useAppStore.getState = () => mockAppState;
  return { useAppStore };
});

jest.mock('../../../src/stores/remoteServerStore', () => {
  const useRemoteServerStore: any = (selector: any) => (selector ? selector(mockRemoteState) : mockRemoteState);
  useRemoteServerStore.getState = () => mockRemoteState;
  return { useRemoteServerStore };
});

jest.mock('../../../src/stores/agentStore', () => {
  const useAgentStore: any = () => mockAgentState;
  useAgentStore.getState = () => mockAgentState;
  return { isPal: (agent: any) => agent?.kind === 'pal', useAgentStore };
});

jest.mock('../../../src/agents/AgentEditorPickers', () => ({ AgentSkillsSection: () => null, AgentToolsSection: () => null }));
jest.mock('../../../src/agents/AgentEditorExtras', () => ({
  AgentModelFallbackNotice: () => null, AgentRoleHelp: () => null, DeleteAgentSection: () => null, SpecialistToggle: () => null,
}));
jest.mock('../../../src/agents/AgentPortraitEditor', () => ({ AgentPortraitEditor: () => null }));
jest.mock('../../../src/agents/AgentTemplatePicker', () => ({ AgentTemplatePicker: () => null }));
jest.mock('../../../src/agents/agentTemplates', () => ({
  templateForm: () => ({ formData: { name: '', description: '', systemPrompt: '' }, skills: [], toolsCustom: false, tools: [] }),
}));
jest.mock('../../../src/components/AgentWorkbench', () => ({ AgentWorkbench: () => null }));
jest.mock('../../../src/components/ProjectChips', () => ({ ProjectChips: () => null }));
jest.mock('../../../src/components/VoiceProfileChips', () => ({ VoiceProfileChips: () => null }));
jest.mock('../../../src/components/CustomAlert', () => ({
  CustomAlert: () => null,
  showAlert: (title: string, message: string) => ({ visible: true, title, message, buttons: [] }),
  hideAlert: () => ({ visible: false, title: '', message: '', buttons: [] }),
  initialAlertState: { visible: false, title: '', message: '', buttons: [] },
}));
jest.mock('../../../src/services/tools/chatTools', () => ({ canonicalizeToolIds: (ids: string[]) => ids }));
jest.mock('react-native-safe-area-context', () => {
  const ReactLocal = require('react');
  const { View } = require('react-native');
  return { SafeAreaView: (props: any) => ReactLocal.createElement(View, props, props.children) };
});

import { AgentEditScreen } from '../../../src/screens/AgentEditScreen';
import { useUnsaved } from '../../../src/shell/unsavedChanges';

function clickDiscard(alert: jest.SpyInstance) {
  alert.mockImplementation((_title: any, _message: any, buttons: any) => {
    buttons?.find((button: any) => button.text === 'Discard changes')?.onPress?.();
  });
}

describe('AgentEditScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    for (const key of Object.keys(mockAgents)) delete mockAgents[key];
    mockAppState.settings.enabledTools = ['search_knowledge_base'];
    mockRemoteState.servers = [];
    mockRemoteState.discoveredModels = {};
    mockParams = {};
    mockBeforeRemoveListener = null;
    useUnsaved.setState({ sources: {} });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('closes a clean new form without an unsaved prompt', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const view = render(<AgentEditScreen />);
    fireEvent.press(view.getByText('Cancel'));
    expect(alert).not.toHaveBeenCalled();
    expect(mockNavigation.goBack).toHaveBeenCalled();
  });

  it('closes an unchanged existing agent without an unsaved prompt', () => {
    mockAgents.atlas = { id: 'atlas', name: 'Atlas', description: 'Maps', systemPrompt: 'Help the user.', kind: 'agent' };
    mockParams = { agentId: 'atlas' };
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const view = render(<AgentEditScreen />);
    expect(view.getByDisplayValue('Atlas')).toBeTruthy();
    fireEvent.press(view.getByText('Cancel'));
    expect(alert).not.toHaveBeenCalled();
    expect(mockNavigation.goBack).toHaveBeenCalled();
  });

  it('asks before closing a dirty form and stays when the person keeps editing', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const view = render(<AgentEditScreen />);
    fireEvent.changeText(view.getByLabelText('Agent name'), 'My Agent');
    fireEvent.press(view.getByText('Cancel'));
    expect(alert).toHaveBeenCalledWith('Unsaved changes', expect.stringContaining('My Agent'), expect.anything());
    expect(mockNavigation.goBack).not.toHaveBeenCalled();
  });

  it('closes when the person chooses Discard changes on Cancel', () => {
    const alert = jest.spyOn(Alert, 'alert');
    clickDiscard(alert);
    const view = render(<AgentEditScreen />);
    fireEvent.changeText(view.getByLabelText('Agent name'), 'My Agent');
    fireEvent.press(view.getByText('Cancel'));
    expect(alert).toHaveBeenCalled();
    expect(mockNavigation.goBack).toHaveBeenCalledTimes(1);
    expect(useUnsaved.getState().sources).toEqual({});
  });

  it('blocks back navigation when dirty and dispatches the action only after discard', () => {
    const alert = jest.spyOn(Alert, 'alert');
    clickDiscard(alert);
    const view = render(<AgentEditScreen />);
    fireEvent.changeText(view.getByLabelText('Agent name'), 'My Agent');
    expect(mockBeforeRemoveListener).toBeTruthy();
    const preventDefault = jest.fn();
    mockBeforeRemoveListener!({ preventDefault, data: { action: { type: 'GO_BACK' } } });
    expect(preventDefault).toHaveBeenCalled();
    expect(alert).toHaveBeenCalledWith('Unsaved changes', expect.stringContaining('Leave anyway'), expect.anything());
    expect(mockNavigation.dispatch).toHaveBeenCalledWith({ type: 'GO_BACK' });
  });

  it('does not block back navigation on a clean form', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    render(<AgentEditScreen />);
    expect(mockBeforeRemoveListener).toBeTruthy();
    const preventDefault = jest.fn();
    mockBeforeRemoveListener!({ preventDefault, data: { action: { type: 'GO_BACK' } } });
    expect(preventDefault).not.toHaveBeenCalled();
    expect(alert).not.toHaveBeenCalled();
  });

  it('saves edits without an unsaved prompt and then closes', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const view = render(<AgentEditScreen />);
    fireEvent.changeText(view.getByLabelText('Agent name'), 'My Agent');
    fireEvent.changeText(view.getByLabelText('System prompt'), 'Be clear and kind.');
    fireEvent.press(view.getByText('Save'));
    expect(mockCreateAgent).toHaveBeenCalledWith(expect.objectContaining({
      name: 'My Agent', systemPrompt: 'Be clear and kind.', kind: 'agent',
    }));
    expect(mockNavigation.goBack).toHaveBeenCalled();
    expect(alert).not.toHaveBeenCalled();
  });

  it('lists remote models with the server label and saves the chosen remote model id', () => {
    mockRemoteState.servers = [{ id: 'server-1', name: 'Home PC' }];
    mockRemoteState.discoveredModels = { 'server-1': [{ id: 'remote-qwen', name: 'Qwen 3' }] };
    const view = render(<AgentEditScreen />);
    expect(view.getByText('Local Llama')).toBeTruthy();
    expect(view.getByText('Qwen 3 · Home PC')).toBeTruthy();
    fireEvent.press(view.getByTestId('model-chip-remote-remote-qwen'));
    fireEvent.changeText(view.getByLabelText('Agent name'), 'Remote Agent');
    fireEvent.changeText(view.getByLabelText('System prompt'), 'Use the remote model.');
    fireEvent.press(view.getByText('Save'));
    expect(mockCreateAgent).toHaveBeenCalledWith(expect.objectContaining({ modelId: 'remote-qwen' }));
  });
});

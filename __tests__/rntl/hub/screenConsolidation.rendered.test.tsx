/**
 * S2-05 consolidated hubs: each hub shows existing tools in tabs over their original stores, keeps old routes intact,
 * and the Models Backups tab has the real failover and API key controls inline.
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { LearningMemoryHubScreen } from '../../../src/hubs/LearningMemoryHubScreen';
import { KnowledgeLibraryHubScreen } from '../../../src/hubs/KnowledgeLibraryHubScreen';
import { FilesFoldersHubScreen } from '../../../src/hubs/FilesFoldersHubScreen';
import { DocumentsDataHubScreen } from '../../../src/hubs/DocumentsDataHubScreen';
import { DocumentsWorkspaceScreen } from '../../../src/hub/DocumentsWorkspaceScreen';
import { ConnectionsAutomationHubScreen } from '../../../src/hubs/ConnectionsAutomationHubScreen';
import { LearnHubScreen } from '../../../src/hubs/LearnHubScreen';
import { ModelHubScreen } from '../../../src/settings/ModelHubScreen';
import { useWidgetInstances } from '../../../src/widgets/host/instances';
import { useLearningStore } from '../../../src/learning/store';
import { usePlanStore } from '../../../src/study/planStore';
import { useMcpStore } from '../../../src/stores/mcpStore';
import { useProviderFallbackStore } from '../../../src/services/providerFallback';
import { useRemoteServerStore } from '../../../src/stores/remoteServerStore';
import { useExerciseStore } from '../../../src/study/exercises';

const mockGo = jest.fn();
const mockParams: { tab?: string } = {};
jest.mock('../../../src/shell/destinations', () => ({
  go: (...args: unknown[]) => mockGo(...args),
  goTab: (...args: unknown[]) => mockGo(...args),
  openEmergency: jest.fn(),
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => false, setOptions: jest.fn(), addListener: jest.fn(() => jest.fn()) }),
  useRoute: () => ({ params: mockParams }),
  useFocusEffect: jest.fn(),
  useIsFocused: () => true,
}));

beforeEach(() => {
  mockGo.mockClear();
  delete mockParams.tab;
  useWidgetInstances.setState({ instances: {}, favorites: [], recent: [] });
  useMcpStore.setState({ servers: [] });
  useProviderFallbackStore.setState({ enabled: false, targets: [] });
  useRemoteServerStore.setState({ servers: [], discoveredModels: {}, activeServerId: null } as never);
});

it('AI Learning & Memory opens history and Teach the AI tabs over the same stores', async () => {
  useLearningStore.setState({ experts: [{ id: 'expert-taxes-1', name: 'Taxes' } as never], state: {}, config: {} });
  const view = render(<LearningMemoryHubScreen />);
  expect(view.getByTestId('learning-memory-hub')).toBeTruthy();
  expect(view.getByTestId('learning-memory-hub-tab-history')).toBeTruthy();
  expect(view.getByTestId('learning-memory-hub-tab-teach')).toBeTruthy();
  await waitFor(() => expect(view.getByTestId('subject-name')).toBeTruthy());
  fireEvent.press(view.getByTestId('learning-memory-hub-tab-teach'));
  await waitFor(() => expect(view.getByTestId('new-expert-input')).toBeTruthy());
  expect(view.getByTestId('subject-expert-taxes-1')).toBeTruthy();
  // Embedded tools do not draw a second back button.
  expect(view.getAllByLabelText('Back')).toHaveLength(1);
});

it('Knowledge & Library keeps the knowledge base and offline library, and deep links to a tab', async () => {
  mockParams.tab = 'library';
  const view = render(<KnowledgeLibraryHubScreen />);
  expect(view.getByTestId('knowledge-library-hub-tab-knowledge')).toBeTruthy();
  await waitFor(() => expect(view.getByTestId('knowledge-library-hub-body-library')).toBeTruthy());
  fireEvent.press(view.getByTestId('knowledge-library-hub-tab-knowledge'));
  await waitFor(() => expect(view.getByTestId('knowledge-now')).toBeTruthy());
  expect(view.getByTestId('knowledge-tab-documents')).toBeTruthy();
  fireEvent.press(view.getByTestId('knowledge-library-hub-tab-library'));
  await waitFor(() => expect(view.getByText('What this is')).toBeTruthy());
});

it('Files & Folders shows the shared file library and the folder helper', async () => {
  const view = render(<FilesFoldersHubScreen />);
  expect(view.getByTestId('files-folders-hub-tab-files')).toBeTruthy();
  expect(view.getByTestId('files-folders-hub-tab-folders')).toBeTruthy();
  await waitFor(() => expect(view.getByTestId('library-search')).toBeTruthy());
  fireEvent.press(view.getByTestId('files-folders-hub-tab-folders'));
  await waitFor(() => expect(view.getByTestId('folder-choose')).toBeTruthy());
  expect(view.getByText(/nothing is deleted/)).toBeTruthy();
});

it('Documents & data adds files and versions and the CSV editor to the existing document hub', async () => {
  const view = render(<DocumentsDataHubScreen />);
  for (const id of ['slides', 'files', 'document', 'sheet', 'pdf']) expect(view.getByTestId(`documents-workspace-tab-${id}`)).toBeTruthy();
  fireEvent.press(view.getByTestId('documents-workspace-tab-sheet'));
  await waitFor(() => expect(view.getByTestId('hub-editor-sheet')).toBeTruthy());
  await waitFor(() => expect(view.getByTestId('sheet-grid')).toBeTruthy());
  fireEvent.press(view.getByTestId('documents-workspace-tab-files'));
  await waitFor(() => expect(view.getByTestId('library-search')).toBeTruthy());
  fireEvent.press(view.getByTestId('documents-workspace-tab-document'));
  await waitFor(() => expect(view.getByTestId('hub-editor-document')).toBeTruthy());
  // The old route name mounts the same hub, so existing deep links keep working.
  const legacy = render(<DocumentsWorkspaceScreen />);
  expect(legacy.getByTestId('documents-workspace')).toBeTruthy();
});

it('Connections & Automation shows honest cost categories and opens existing setup and test screens', async () => {
  const view = render(<ConnectionsAutomationHubScreen />);
  expect(view.getByTestId('connections-automation-hub')).toBeTruthy();
  for (const id of ['free', 'key-required', 'oauth']) expect(view.getByTestId(`connection-category-${id}`)).toBeTruthy();
  // Everything in "local" (command servers, hooks, the local API, SSH hosts, sandbox backends) needs the Windows app.
  expect(view.queryByTestId('connection-category-local')).toBeNull();
  expect(view.getByTestId('connection-cost-remote-api').props.children).toMatch(/charge/i);
  expect(view.getByTestId('connection-test-github').props.children).toMatch(/Test connection/);
  fireEvent.press(view.getByTestId('connection-open-local-ai-servers'));
  expect(mockGo).toHaveBeenCalledWith('RemoteServers', undefined);
  fireEvent.press(view.getByTestId('connection-open-failover-keys'));
  expect(mockGo).toHaveBeenCalledWith('ModelHub', { tab: 'backup' });

  fireEvent.press(view.getByTestId('connections-automation-hub-tab-mcp'));
  await waitFor(() => expect(view.getByTestId('mcp-empty')).toBeTruthy());
  expect(view.queryByLabelText('Go back')).toBeNull();
  fireEvent.press(view.getByTestId('connections-automation-hub-tab-apis'));
  await waitFor(() => expect(view.getByTestId('connections-apis')).toBeTruthy());
  fireEvent.press(view.getByTestId('dest-api-failover'));
  expect(mockGo).toHaveBeenCalledWith('ModelHub', { tab: 'backup' });
  // Hooks run commands, so a phone build has no tab for them.
  expect(view.queryByTestId('connections-automation-hub-tab-hooks')).toBeNull();
});

it('Learn hub embeds the planner and exam prep and lists tutor and travel tools', async () => {
  usePlanStore.setState({ exams: [{ name: 'REG', date: '2099-01-01', topics: ['Basis'] }], done: [] });
  const view = render(<LearnHubScreen />);
  expect(view.getByTestId('learn-hub')).toBeTruthy();
  await waitFor(() => expect(view.getByTestId('plan-add')).toBeTruthy());
  expect(view.getByTestId('exam-days-REG')).toBeTruthy();
  fireEvent.press(view.getByTestId('learn-hub-tab-exams'));
  await waitFor(() => expect(view.getByTestId('cpa-setup')).toBeTruthy());
  fireEvent.press(view.getByTestId('learn-hub-tab-tutor'));
  await waitFor(() => expect(view.getByTestId('learn-tutor')).toBeTruthy());
  expect(view.getByTestId('dest-learn-teach')).toBeTruthy();
  expect(view.getByTestId('dest-learn-practice')).toBeTruthy();
  fireEvent.press(view.getByTestId('learn-hub-tab-languages'));
  await waitFor(() => expect(view.getByTestId('learn-languages')).toBeTruthy());
  fireEvent.press(view.getByTestId('dest-learn-phrases'));
  expect(mockGo).toHaveBeenCalledWith('Phrases', undefined);
  // Existing study and practice state is untouched by opening the hub.
  expect(usePlanStore.getState().exams.map((e) => e.name)).toEqual(['REG']);
  expect(Object.keys(useExerciseStore.getState().exercises)).toEqual([]);
});

it('Models Backups tab is Failover and API keys with working inline setup controls', async () => {
  mockParams.tab = 'backup';
  useRemoteServerStore.setState({
    servers: [{ id: 's1', name: 'Home', endpoint: 'http://127.0.0.1:11434', providerType: 'openai-compatible', createdAt: '2026-01-01' }],
    discoveredModels: {}, activeServerId: 's1',
  } as never);
  const view = render(<ModelHubScreen />);
  expect(view.getByTestId('model-hub-panel-backup')).toBeTruthy();
  expect(view.getByText('Failover and API keys')).toBeTruthy();
  await waitFor(() => expect(view.getByTestId('backup-servers-panel')).toBeTruthy());
  expect(view.getByTestId('backup-empty')).toBeTruthy();
  fireEvent(view.getByTestId('backup-enabled'), 'valueChange', true);
  expect(useProviderFallbackStore.getState().enabled).toBe(true);
  fireEvent.press(view.getByTestId('backup-add-button-s1'));
  expect(useProviderFallbackStore.getState().targets).toEqual([{ serverId: 's1' }]);
  expect(view.getByTestId('backup-target-0')).toBeTruthy();
  expect(view.getByTestId('key-pool-input-s1')).toBeTruthy();
  // The full-screen link is still offered for the old Backup servers route.
  fireEvent.press(view.getByText('Backup servers'));
  expect(view.getByTestId('model-hub-tab-backup')).toBeTruthy();
});

/** Atlantis shared screens: the Tools library, Model manager, Memory and knowledge, Settings search and the Atlas agent workspace. */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

const mockNavigate = jest.fn();
let mockParams: Record<string, unknown> = {};
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn(), canGoBack: () => false, getParent: () => ({ navigate: mockNavigate }) }),
  useRoute: () => ({ params: mockParams }) }));
const mockGo = jest.fn();
jest.mock('../../src/shell/destinations', () => ({ ...jest.requireActual('../../src/shell/destinations'), go: (...a: unknown[]) => mockGo(...a), goTab: (...a: unknown[]) => mockGo(...a) }));
const mockService = { getResourceUsage: jest.fn(async () => ({ memoryUsed: 2e9, memoryTotal: 8e9, memoryAvailable: 6e9, memoryUsagePercent: 25, estimatedModelMemory: 1e9 })),
  subscribe: jest.fn(() => () => undefined), getPerformanceStats: jest.fn(() => null), loadTextModel: jest.fn(async () => undefined), unloadTextModel: jest.fn(async () => undefined), unloadAllModels: jest.fn(async () => undefined), selectTextModel: jest.fn() };
jest.mock('../../src/services/activeModelService', () => ({ activeModelService: mockService }));

beforeEach(() => { installNativeBoundary({ fs: true }); mockNavigate.mockClear(); mockGo.mockClear(); mockParams = {}; });

it('searches the Tools library, favorites a tool, and hides and shows it again', () => {
  const rtl = requireRTL();
  const React = require('react');
  require('../../src/widgets/host/builtin');
  const { ToolsLibraryScreen } = require('../../src/toolsLibrary/ToolsLibraryScreen');
  const { useWidgetInstances } = require('../../src/widgets/host/instances');
  const { useHiddenTools } = require('../../src/toolsLibrary/hiddenTools');
  const view = rtl.render(React.createElement(ToolsLibraryScreen));
  expect(view.getByTestId('tools-library')).toBeTruthy();
  // The combined tools are in the library; the separate entries they replaced are not.
  expect(view.getByTestId('tools-item-app:CodeWorkspace')).toBeTruthy();
  expect(view.getByTestId('tools-item-app:DocumentsData')).toBeTruthy();
  expect(view.queryByTestId('tools-item-app:DocumentsWorkspace')).toBeNull();
  expect(view.getByTestId('tools-item-app:WidgetStudio')).toBeTruthy();
  expect(view.queryByTestId('tools-item-app:MyPractice')).toBeNull();
  // Unusual tools are folded away from the main groups until opened.
  expect(view.getByTestId('tools-unusual')).toBeTruthy();
  expect(view.queryByTestId('tools-item-app:Journal')).toBeNull();
  rtl.fireEvent.press(view.getByTestId('tools-unusual-toggle'));
  expect(view.getByTestId('tools-item-app:Journal')).toBeTruthy();
  expect(view.getByTestId('tools-item-app:TimeCapsule')).toBeTruthy();
  expect(view.getByTestId('tools-item-app:People')).toBeTruthy();
  expect(view.getByTestId('tools-item-app:DrugReference')).toBeTruthy();
  expect(view.getByTestId('tools-item-app:FieldGuides')).toBeTruthy();
  rtl.fireEvent.changeText(view.getByTestId('tools-search'), 'model manager');
  expect(view.getByTestId('tools-item-app:ModelManager')).toBeTruthy();
  rtl.fireEvent.changeText(view.getByTestId('tools-search'), 'zzqx nothing');
  expect(view.getByTestId('tools-no-match')).toBeTruthy();
  rtl.fireEvent.changeText(view.getByTestId('tools-search'), 'calculator');
  const calc = view.getAllByTestId(/^tools-item-/)[0].props.testID.replace('tools-item-', '');
  rtl.fireEvent.press(view.getByTestId(`tools-fav-${calc}`));
  expect(useWidgetInstances.getState().favorites).toContain(calc);
  rtl.fireEvent.press(view.getByTestId(`tools-hide-${calc}`));
  expect(view.queryByTestId(`tools-item-${calc}`)).toBeNull();
  expect(useHiddenTools.getState().hidden).toContain(calc);
  rtl.fireEvent.changeText(view.getByTestId('tools-search'), '');
  rtl.fireEvent.press(view.getByTestId('tools-hidden-toggle'));
  rtl.fireEvent.press(view.getByTestId(`tools-hide-${calc}`));
  expect(useHiddenTools.getState().hidden).not.toContain(calc);
  expect(view.getAllByTestId(/^tools-item-/).some((n: any) => n.props.testID === `tools-item-${calc}`)).toBe(true);
});

it('manages installed models inside the Models hub with load, unload, test, tier and memory actions', async () => {
  const rtl = requireRTL();
  const React = require('react');
  mockParams = { tab: 'installed' };
  const { ModelHubScreen } = require('../../src/settings/ModelHubScreen');
  const { useAppStore } = require('../../src/stores/appStore');
  useAppStore.setState({ downloadedModels: [{ id: 'm1', name: 'Small chat', fileSize: 1e9 }, { id: 'm2', name: 'Big chat', fileSize: 4e9 }] as any, activeModelId: 'm1', loadedTextModelId: 'm1' });
  const view = rtl.render(React.createElement(ModelHubScreen));
  await rtl.waitFor(() => expect(view.getByTestId('model-memory')).toBeTruthy());
  expect(view.getByTestId('installed-models-panel')).toBeTruthy();
  expect(view.getByTestId('model-row-m1')).toBeTruthy();
  expect(view.getByTestId('model-row-m2')).toBeTruthy();
  expect(view.getByTestId('model-tier-m2')).toBeTruthy();
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('model-unload-m1')); });
  expect(mockService.unloadTextModel).toHaveBeenCalled();
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('model-load-m2')); });
  expect(mockService.selectTextModel).toHaveBeenCalledWith('m2');
  expect(mockService.loadTextModel).toHaveBeenCalledWith('m2');
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('model-tier-m2-tiny')); });
  await rtl.waitFor(() => expect(view.getByTestId('model-tier-m2')).toHaveTextContent(/Limited/));
  rtl.fireEvent.press(view.getByTestId('model-test-m1'));
  expect(mockNavigate).toHaveBeenCalledWith('ModelTest', { modelId: 'm1' });
  expect(view.queryByTestId('model-error')).toBeNull();
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('model-unload-all')); });
  expect(mockService.unloadAllModels).toHaveBeenCalled();
});

it('forwards the legacy Model manager route to the Models hub installed tab', () => {
  const rtl = requireRTL();
  const React = require('react');
  const { ModelManagerScreen } = require('../../src/modelManager/ModelManagerScreen');
  const view = rtl.render(React.createElement(ModelManagerScreen));
  expect(view.getByTestId('model-manager-redirect')).toBeTruthy();
  expect(mockNavigate).toHaveBeenCalledWith('ModelHub', { tab: 'installed' });
});

it('lists, searches and corrects remembered facts, and says what each kind of chat can read', () => {
  const rtl = requireRTL();
  const React = require('react');
  const { MemoryCenterScreen } = require('../../src/memoryCenter/MemoryCenterScreen');
  const { useAboutMe } = require('../../src/stores/aboutMeStore');
  useAboutMe.setState({ memories: ['I prefer short answers', 'My cat is called Pip'] });
  const view = rtl.render(React.createElement(MemoryCenterScreen));
  expect(view.getByTestId('memory-me-0')).toBeTruthy();
  rtl.fireEvent.changeText(view.getByTestId('memory-search'), 'cat');
  expect(view.queryByTestId('memory-me-0')).toBeNull();
  expect(view.getByTestId('memory-me-1')).toBeTruthy();
  rtl.fireEvent.press(view.getByTestId('memory-edit-me-1'));
  rtl.fireEvent.changeText(view.getByTestId('memory-edit-input'), 'My cat is called Pippin');
  rtl.fireEvent.press(view.getByTestId('memory-edit-save'));
  expect(useAboutMe.getState().memories[1]).toBe('My cat is called Pippin');
  expect(view.getByTestId('memory-access')).toBeTruthy();
});

it('opens emergency help first from the Atlas workspace and keeps the offline library there', () => {
  const rtl = requireRTL();
  const React = require('react');
  const { AtlasWorkspaceScreen } = require('../../src/agents/AtlasWorkspaceScreen');
  // Offline: any network call fails, and the workspace still opens with everything it needs on the device.
  const realFetch = global.fetch;
  const offline = jest.fn(() => Promise.reject(new Error('offline')));
  global.fetch = offline as unknown as typeof fetch;
  try {
    const view = rtl.render(React.createElement(AtlasWorkspaceScreen));
    rtl.fireEvent.press(view.getByTestId('atlas-emergency'));
    expect(mockNavigate).toHaveBeenCalledWith('Emergency');
    expect(view.getByTestId('atlas-offgrid')).toBeTruthy();
    rtl.fireEvent.press(view.getByTestId('atlas-library'));
    const { ATLAS_LIBRARY_ROUTE } = require('../../src/agents/atlasWorkspace');
    expect(mockNavigate).toHaveBeenCalledWith(ATLAS_LIBRARY_ROUTE);
    expect(offline).not.toHaveBeenCalled();
  } finally { global.fetch = realFetch; }
});

it('shows favorite tools and recent artifacts on Home, and a project overview with its own pins', () => {
  const rtl = requireRTL();
  const React = require('react');
  require('../../src/widgets/host/builtin');
  const { HomeFavoritesSection, HomeArtifactsSection, HomePinnedSection } = require('../../src/screens/HomeScreen/HomeLaunchpadSections');
  const { ProjectOverview, ProjectPinnedTools } = require('../../src/projects/ProjectWorkspacePanels');
  const { useWidgetInstances } = require('../../src/widgets/host/instances');
  const { useArtifacts } = require('../../src/artifacts/store');
  const navigation = { navigate: mockNavigate };
  useWidgetInstances.setState({ instances: {}, favorites: [], recent: [] });
  const empty = rtl.render(React.createElement(HomeFavoritesSection, { navigation }));
  rtl.fireEvent.press(empty.getByTestId('home-tools-library'));
  expect(mockNavigate).toHaveBeenCalledWith('ToolsLibrary');
  const noPins = rtl.render(React.createElement(HomePinnedSection, { navigation }));
  expect(noPins.queryByText('Pinned tools')).toBeNull();
  expect(noPins.getByTestId('home-widgets-create')).toBeTruthy();

  useWidgetInstances.setState({ favorites: ['app:ModelManager'] });
  const favs = rtl.render(React.createElement(HomeFavoritesSection, { navigation }));
  expect(favs.getByTestId('home-fav-app:ModelManager')).toBeTruthy();

  useArtifacts.setState({ artifacts: [{ id: 'a1', title: 'Quarterly plan', format: 'md', content: '', createdAt: 1, updatedAt: 2 }] } as any);
  const arts = rtl.render(React.createElement(HomeArtifactsSection, { navigation }));
  rtl.fireEvent.press(arts.getByTestId('home-artifact-a1'));
  expect(mockNavigate).toHaveBeenCalledWith('Artifacts', { artifactId: 'a1' });

  const overview = rtl.render(React.createElement(ProjectOverview, { projectId: 'p1' }));
  rtl.fireEvent.press(overview.getByTestId('project-overview-chats'));
  expect(mockGo).toHaveBeenCalledWith('ProjectChats', { projectId: 'p1' });
  const pins = rtl.render(React.createElement(ProjectPinnedTools, { projectId: 'p1', projectName: 'Clients' }));
  rtl.fireEvent.press(pins.getByTestId('project-pin-tool'));
  expect(mockGo).toHaveBeenCalledWith('ToolsLibrary', { pinTo: 'project:p1', projectName: 'Clients' });
});

it('lists agents with Atlas as its own card, finds them by name, and filters tasks with a link back to their work', () => {
  const rtl = requireRTL();
  const React = require('react');
  const { AgentsScreen } = require('../../src/shell/AgentsScreen');
  const agents = rtl.render(React.createElement(AgentsScreen));
  rtl.fireEvent.press(agents.getByTestId('atlas-open-workspace'));
  expect(mockGo).toHaveBeenCalledWith('AtlasHub');
  rtl.fireEvent.changeText(agents.getByTestId('agent-search'), 'qqzzx');
  expect(agents.getByTestId('agents-no-match')).toBeTruthy();

  const { TaskCenterScreen } = require('../../src/tasks/TaskCenterScreen');
  const { useTasks } = require('../../src/tasks/taskRegistry');
  useTasks.setState({ tasks: [] });
  rtl.act(() => { useTasks.getState().start({ type: 'import', title: 'Reading the lease', link: { label: 'Open the project', route: 'ProjectDetail', params: { projectId: 'p1' } } }); });
  const id = useTasks.getState().tasks[0].id;
  const tasks = rtl.render(React.createElement(TaskCenterScreen));
  rtl.fireEvent.press(tasks.getByTestId(`task-open-${id}`));
  expect(mockGo).toHaveBeenCalledWith('ProjectDetail', { projectId: 'p1' });
  rtl.fireEvent.press(tasks.getByTestId('task-filter-failed'));
  expect(tasks.getByTestId('tasks-filter-empty')).toBeTruthy();
  rtl.fireEvent.press(tasks.getByTestId('task-filter-active'));
  expect(tasks.getByText('Reading the lease')).toBeTruthy();
});

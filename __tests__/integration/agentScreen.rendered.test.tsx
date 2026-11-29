/**
 * Agent mode as the person uses it: say a goal, see EVERY step listed, switch one off and reword another, run, watch each step's result, and find the plan again later.
 * Fakes only the device boundary (llama.rn text engine, files, RAM).
 */
import { installNativeBoundary, GB, requireRTL } from '../harness/nativeBoundary';
import { createDownloadedModel } from '../utils/factories';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }) }));

it('lists every step of the plan before anything runs, runs only the approved ones, and keeps the plan', async () => {
  const boundary = installNativeBoundary({ llama: true, fs: true, ram: { platform: 'android', totalBytes: 12 * GB, availBytes: 8 * GB } });
  const rtl = requireRTL();
  const React = require('react');
  const { useAppStore } = require('../../src/stores');
  const { hardwareService } = require('../../src/services/hardware');
  const { useArtifacts } = require('../../src/artifacts/store');
  const { AgentScreen } = require('../../src/agent/AgentScreen');
  useAppStore.getState().updateSettings({ inferenceBackend: 'cpu' });
  boundary.fs!.seedFile('/models/small.gguf', 500 * 1024 * 1024);
  await hardwareService.refreshMemoryInfo();
  useAppStore.setState({ downloadedModels: [createDownloadedModel({ id: 'llm', engine: 'llama', filePath: '/models/small.gguf', fileSize: 500 * 1024 * 1024 })], activeModelId: 'llm' });

  boundary.llama!.scriptCompletion({ text: '1. Collect the meeting decisions\n2. Draft the email to the team\n3. List the tasks with owners\n4. Check the dates in the tasks' });
  const screen = rtl.render(React.createElement(AgentScreen));
  rtl.fireEvent.changeText(screen.getByTestId('agent-goal'), 'Turn my meeting notes into an email and a task list');
  rtl.fireEvent.press(screen.getByTestId('agent-plan'));
  expect(await screen.findByTestId('agent-step-3', {}, { timeout: 8000 })).toBeTruthy(); // all four steps are on screen
  for (let i = 0; i < 4; i++) expect(screen.getByTestId(`agent-step-${i}`)).toBeTruthy();
  expect(screen.getByTestId('agent-text-1').props.value).toBe('Draft the email to the team');
  expect(screen.getByText('Run 4 steps')).toBeTruthy();

  rtl.fireEvent(screen.getByTestId('agent-switch-3'), 'valueChange', false); // skip the last step
  rtl.fireEvent.changeText(screen.getByTestId('agent-text-1'), 'Draft a short email to the team');
  expect(screen.getByText('Run 3 steps')).toBeTruthy();
  expect(screen.getByTestId('agent-step-status-3').props.accessibilityLabel).toBe('skipped');

  boundary.llama!.scriptCompletion({ text: 'Result of this step is ready.' });
  rtl.fireEvent.press(screen.getByTestId('agent-run'));
  await rtl.waitFor(() => expect(screen.getByTestId('agent-counts').props.children.join('')).toMatch(/3 of 3 steps done · 1 skipped/), { timeout: 20000 });
  expect(screen.getByTestId('agent-result-0').props.children).toMatch(/Result of this step/);
  expect(screen.getByTestId('agent-step-status-2').props.accessibilityLabel).toBe('done');
  expect(screen.getByTestId('agent-step-status-3').props.accessibilityLabel).toBe('skipped');
  expect(screen.queryByTestId('agent-run')).toBeNull(); // finished: nothing left to run

  const saved = useArtifacts.getState().artifacts.find((a: any) => a.title.startsWith('Agent: '));
  expect(JSON.parse(saved.data)).toMatchObject({ state: 'done' });
  expect(JSON.parse(saved.data).steps[1].text).toBe('Draft a short email to the team');
  rtl.fireEvent.press(screen.getByTestId('agent-back'));
  expect(screen.getByTestId(`agent-past-${saved.id}`)).toBeTruthy(); // found again later
}, 60000);

it('asks for a real goal, and says so when the AI cannot write a plan', async () => {
  const boundary = installNativeBoundary({ llama: true, fs: true, ram: { platform: 'android', totalBytes: 12 * GB, availBytes: 8 * GB } });
  const rtl = requireRTL();
  const React = require('react');
  const { useAppStore } = require('../../src/stores');
  const { hardwareService } = require('../../src/services/hardware');
  const { AgentScreen } = require('../../src/agent/AgentScreen');
  useAppStore.getState().updateSettings({ inferenceBackend: 'cpu' });
  boundary.fs!.seedFile('/models/small.gguf', 500 * 1024 * 1024);
  await hardwareService.refreshMemoryInfo();
  useAppStore.setState({ downloadedModels: [createDownloadedModel({ id: 'llm', engine: 'llama', filePath: '/models/small.gguf', fileSize: 500 * 1024 * 1024 })], activeModelId: 'llm' });
  const screen = rtl.render(React.createElement(AgentScreen));
  rtl.fireEvent.changeText(screen.getByTestId('agent-goal'), 'hi');
  rtl.fireEvent.press(screen.getByTestId('agent-plan'));
  expect(await screen.findByText('Say what you want done in a few words.')).toBeTruthy();
  boundary.llama!.scriptCompletion({ text: 'I cannot plan that.' });
  rtl.fireEvent.changeText(screen.getByTestId('agent-goal'), 'Organise my whole week');
  rtl.fireEvent.press(screen.getByTestId('agent-plan'));
  expect(await screen.findByText(/did not write usable steps|did not write a usable plan/, {}, { timeout: 8000 })).toBeTruthy();
  expect(screen.queryByTestId('agent-step-0')).toBeNull();
}, 60000);

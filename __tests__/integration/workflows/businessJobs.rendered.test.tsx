/** "Plan my work day": the model ranks the jobs, code keeps the plan inside the hours given. The model is the device boundary. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }) }));
const mockModel = { reply: '' };
jest.mock('../../../src/services/llm', () => ({ llmService: { supportsVision: () => false, generateResponse: jest.fn(async () => mockModel.reply) } }));
jest.mock('../../../src/atlasTools/models', () => ({ ensureTextModel: jest.fn(async () => undefined) }));
jest.mock('../../../src/services/llmJobQueue', () => ({ runBackgroundJob: (fn: () => unknown) => fn() }));

it('puts the urgent jobs in the hours given and leaves the rest for another day', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { WorkflowsScreen } = require('../../../src/workflows/WorkflowsScreen');
  const view = rtl.render(React.createElement(WorkflowsScreen));
  expect(view.getByTestId('workflow-problem-solver')).toBeTruthy();
  rtl.fireEvent.press(view.getByTestId('workflow-day-plan'));

  mockModel.reply = JSON.stringify({ tasks: [
    { name: 'Sort old files', minutes: 90, priority: 3 },
    { name: 'File the sales tax return', minutes: 45, priority: 1 },
  ] });
  rtl.fireEvent.changeText(view.getByTestId('workflow-field-hours'), '1');
  rtl.fireEvent.changeText(view.getByTestId('workflow-text'), 'Sort old files\nFile the sales tax return');
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('workflow-start')); });

  await rtl.waitFor(() => expect(view.getByText(/Plan for today/)).toBeTruthy());
  const shown = view.getByText(/Plan for today/).props.children as string;
  const [today, later] = shown.split('## Another day');
  expect(today).toContain('File the sales tax return (45 min)');
  expect(later).toContain('Sort old files (90 min)');
});

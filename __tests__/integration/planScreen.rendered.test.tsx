/**
 * The project's plan screen, showing what the AI saved through the project_plan tool: phases and their results, the next step (which the
 * person can change), decisions, findings, progress, the problems it stopped on, copy and delete, and the line on the project page.
 */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
let mockParams: any = { projectId: 'proj-1' };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack }),
  useRoute: () => ({ params: mockParams }),
}));

function open() {
  installNativeBoundary({ fs: true });
  mockNavigate.mockClear(); mockGoBack.mockClear();
  const rtl = requireRTL();
  const React = require('react');
  const { Alert } = require('react-native');
  return { rtl, React, Alert, service: require('../../src/planning/planService'), tools: require('../../src/services/tools'), PlanScreen: require('../../src/planning/PlanScreen').PlanScreen, PlanRow: require('../../src/planning/PlanRow').PlanRow };
}
const tool = (tools: any, args: Record<string, unknown>) => tools.executeToolCall({ name: 'project_plan', arguments: args, context: { projectId: 'proj-1' } });

beforeEach(() => jest.resetModules());

it('says so when the project has no plan, and shows nothing on the project page', () => {
  const { rtl, React, PlanScreen, PlanRow } = open();
  const view = rtl.render(React.createElement(PlanScreen));
  expect(view.getByTestId('plan-empty')).toBeTruthy();
  expect(view.getByText(/ask the AI to make a plan/)).toBeTruthy();
  const row = rtl.render(React.createElement(PlanRow, { projectId: 'proj-1' }));
  expect(row.queryByTestId('project-plan-row')).toBeNull();
});

it('shows the plan the AI keeps, lets the person change the next step, copy the plan and delete it', async () => {
  const { rtl, React, Alert, service, tools, PlanScreen } = open();
  await tool(tools, { action: 'create', goal: 'File the partnership return', phases: 'Gather the K-1s; Reconcile the books; Prepare the return' });
  await tool(tools, { action: 'phase', phase: '1', status: 'complete', result: 'All four K-1s collected' });
  await tool(tools, { action: 'decision', text: 'Use the accrual method' });
  await tool(tools, { action: 'finding', text: 'Two K-1s list the wrong EIN' });
  await tool(tools, { action: 'progress', text: 'Asked the partners for corrected K-1s' });
  for (let i = 0; i < 3; i++) await tool(tools, { action: 'error', text: 'The bank export has no dates' });

  const view = rtl.render(React.createElement(PlanScreen));
  expect(rtl.within(view.getByTestId('plan-goal')).queryByText('File the partnership return')).toBeTruthy();
  expect(view.getByTestId('plan-count').props.children.join('')).toBe('1 of 3 phases done · Project');
  expect(rtl.within(view.getByTestId('plan-phase-p1')).queryByText(/Done: All four K-1s collected/)).toBeTruthy();
  expect(rtl.within(view.getByTestId('plan-phase-p2')).queryByText('In progress')).toBeTruthy(); // the next one started by itself
  expect(rtl.within(view.getByTestId('plan-phase-p3')).queryByText('Not started')).toBeTruthy();
  expect(view.getByText('Use the accrual method')).toBeTruthy();
  expect(view.getByText('Two K-1s list the wrong EIN')).toBeTruthy();
  expect(view.getByText(/Asked the partners for corrected K-1s/)).toBeTruthy();
  expect(rtl.within(view.getByTestId('plan-errors')).queryByText(/The bank export has no dates \(3 times\) - the AI stopped and is waiting for you/)).toBeTruthy();

  // The person changes the next step.
  rtl.fireEvent.press(view.getByTestId('plan-next-edit'));
  rtl.fireEvent.changeText(view.getByTestId('plan-next-input'), 'Call the bank for dated statements');
  rtl.fireEvent.press(view.getByTestId('plan-next-save'));
  expect(rtl.within(view.getByTestId('plan-next')).queryByText('Call the bank for dated statements')).toBeTruthy();
  expect(service.usePlans.getState().plans['proj-1'].nextStep).toBe('Call the bank for dated statements'); // the AI sees it too

  const copy = jest.spyOn(require('react-native').Clipboard, 'setString').mockImplementation(() => undefined);
  rtl.fireEvent.press(view.getByTestId('plan-copy'));
  expect(copy).toHaveBeenCalledWith(expect.stringContaining('# File the partnership return'));

  // Deleting asks first.
  const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t: unknown, _m: unknown, buttons: any) => { buttons?.find((b: any) => b.text === 'Delete')?.onPress?.(); });
  rtl.fireEvent.press(view.getByTestId('plan-delete'));
  expect(alert).toHaveBeenCalledWith('Delete this plan?', expect.any(String), expect.any(Array));
  expect(service.usePlans.getState().plans['proj-1']).toBeUndefined();
  expect(mockGoBack).toHaveBeenCalled();
});

it('shows the project page a line about the plan, and opens the plan from it', async () => {
  const { rtl, React, tools, PlanRow } = open();
  await tool(tools, { action: 'create', goal: 'File the partnership return', phases: 'Gather the K-1s; Reconcile the books' });
  await tool(tools, { action: 'phase', phase: '1', status: 'complete', result: 'All four K-1s collected' });
  await tool(tools, { action: 'next', text: 'Call the bank for dated statements' });
  const row = rtl.render(React.createElement(PlanRow, { projectId: 'proj-1' }));
  expect(rtl.within(row.getByTestId('project-plan-row')).queryByText(/Plan: 1 of 2 phases done\. Next: Call the bank for dated statements/)).toBeTruthy();
  rtl.fireEvent.press(row.getByTestId('project-plan-row'));
  expect(mockNavigate).toHaveBeenCalledWith('ProjectPlan', { projectId: 'proj-1' });
});

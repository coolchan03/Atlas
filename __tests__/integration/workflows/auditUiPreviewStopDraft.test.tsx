/**
 * UI checks for the workflow audit fixes: preview before launch, paginated field and question choices, Stop that
 * works while a model call is busy, Cancel at confirmation, failed history keeps the typed draft, the keep-drafts
 * option in the helper editor, and the separate rules-save error with its retry button.
 */
import { Alert } from 'react-native';
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));
const mockAskModel = jest.fn();
const mockAskShaped = jest.fn();
jest.mock('../../../src/study/engine', () => ({
  askModel: (...args: unknown[]) => mockAskModel(...args),
  askShaped: (...args: unknown[]) => mockAskShaped(...args),
}));

const helper = (over: Record<string, unknown> & { id: string; steps: string }) => ({ title: over.id, summary: '', help: '', createdAt: 1, ...over });

async function openScreen() {
  installNativeBoundary({ fs: true });
  const AsyncStorage = require('@react-native-async-storage/async-storage');
  await AsyncStorage.clear();
  mockAskModel.mockReset(); mockAskShaped.mockReset();
  const rtl = requireRTL();
  const React = require('react');
  const { WorkflowsScreen } = require('../../../src/workflows/WorkflowsScreen');
  const { useWorkflowRuns } = require('../../../src/workflows/service');
  const { useCustomHelpers } = require('../../../src/workflows/customHelpers');
  useWorkflowRuns.setState({ runs: [], rules: {} });
  useCustomHelpers.setState({ helpers: [] });
  await useWorkflowRuns.persist.rehydrate().catch(() => undefined);
  return { rtl, React, WorkflowsScreen, useWorkflowRuns, useCustomHelpers };
}

it('previews steps before launch, pages nine field choices and nine answers, and saves the result', async () => {
  const ctx = await openScreen();
  const steps = 'field: Pick | One, Two, Three, Four, Five, Six, Seven, Eight, Nine\nask: Choose one? | A, B, C, D, E, F, G, H, I\nai: Write the choice.';
  ctx.useCustomHelpers.setState({ helpers: [helper({ id: 'paged-ui', steps })] });
  mockAskModel.mockResolvedValue('MODEL-RESULT');
  const view = ctx.rtl.render(ctx.React.createElement(ctx.WorkflowsScreen));
  ctx.rtl.fireEvent.press(view.getByTestId('workflow-custom-paged-ui'));

  expect(view.getByTestId('workflow-step-preview')).toBeTruthy();
  expect(view.getByTestId('workflow-preview-note').props.children).toMatch(/Text-only instructions/);
  ctx.rtl.fireEvent.press(view.getByTestId('workflow-field-f0-next'));
  ctx.rtl.fireEvent.press(view.getByTestId('workflow-field-f0-Nine'));
  expect(view.getByTestId('workflow-field-f0-page').props.children).toEqual(['Page ', 2, ' of ', 2]);

  ctx.rtl.fireEvent.changeText(view.getByTestId('workflow-text'), 'my input');
  await ctx.rtl.act(async () => { ctx.rtl.fireEvent.press(view.getByTestId('workflow-start')); });
  expect(await view.findByTestId('workflow-questions')).toBeTruthy();
  ctx.rtl.fireEvent.press(view.getByTestId('answer-q-next'));
  ctx.rtl.fireEvent.press(view.getByTestId('answer-q-I'));
  await ctx.rtl.act(async () => { ctx.rtl.fireEvent.press(view.getByTestId('workflow-continue')); });

  expect(await view.findByTestId('workflow-confirm')).toBeTruthy();
  expect(mockAskModel).toHaveBeenCalledTimes(1);
  const prompt = mockAskModel.mock.calls[0][1] as string;
  expect(prompt).toContain('Instruction: Write the choice.');
  expect(prompt).toContain('Pick: Nine');
  expect(prompt).toContain('Choose one? I');
  await ctx.rtl.act(async () => { ctx.rtl.fireEvent.press(view.getByTestId('workflow-approve')); });
  expect(await view.findByTestId('workflow-save-note')).toBeTruthy();
  const stored = ctx.useWorkflowRuns.getState().runs[0];
  expect(stored.ctx.note).toBe('# paged-ui\n\nMODEL-RESULT\n');
});

it('shows all steps of a long helper in the preview before launch', async () => {
  const ctx = await openScreen();
  const steps = Array.from({ length: 13 }, (_, i) => `${i + 1}. Step ${i + 1} of the long helper.`).join('\n');
  ctx.useCustomHelpers.setState({ helpers: [helper({ id: 'long-ui', steps })] });
  const view = ctx.rtl.render(ctx.React.createElement(ctx.WorkflowsScreen));
  ctx.rtl.fireEvent.press(view.getByTestId('workflow-custom-long-ui'));
  expect(view.getByTestId('workflow-preview-ambiguous').props.children.join('')).toMatch(/bounded batches/);
  expect(view.queryByTestId('workflow-preview-step-12')).toBeNull();
  ctx.rtl.fireEvent.press(view.getByTestId('workflow-preview-show-all'));
  expect(view.getByTestId('workflow-preview-step-12').props.children.join('')).toContain('13. AI: Step 13 of the long helper. [text-only]');
});

it('stops a running helper while its model call is busy and ignores the late reply', async () => {
  const ctx = await openScreen();
  ctx.useCustomHelpers.setState({ helpers: [helper({ id: 'stop-ui', steps: '1. First.\n2. Second.' })] });
  let askStarted: () => void = () => undefined;
  const started = new Promise<void>((resolve) => { askStarted = resolve; });
  let release: (value: string) => void = (_value: string) => undefined;
  mockAskModel.mockImplementation(() => { askStarted(); return new Promise<string>((resolve) => { release = resolve; }); });
  const view = ctx.rtl.render(ctx.React.createElement(ctx.WorkflowsScreen));
  ctx.rtl.fireEvent.press(view.getByTestId('workflow-custom-stop-ui'));
  ctx.rtl.fireEvent.changeText(view.getByTestId('workflow-text'), 'input text');
  await ctx.rtl.act(async () => { ctx.rtl.fireEvent.press(view.getByTestId('workflow-start')); });
  await started;
  const stop = await view.findByTestId('workflow-stop');
  expect(stop.props.accessibilityState?.disabled).toBeFalsy();
  await ctx.rtl.act(async () => { ctx.rtl.fireEvent.press(stop); await Promise.resolve(); });
  expect((await view.findByTestId('workflow-notice')).props.children).toMatch(/Stopped/);
  await ctx.rtl.act(async () => { release('LATE-REPLY'); await Promise.resolve(); });
  expect(mockAskModel).toHaveBeenCalledTimes(1);
  expect(view.queryByTestId('workflow-confirm')).toBeNull();
  const stored = ctx.useWorkflowRuns.getState().runs[0];
  expect(stored.status).toBe('cancelled');
  expect(stored.ctx.note).toBeUndefined();
});

it('cancels at confirmation from an enabled independent control', async () => {
  const ctx = await openScreen();
  ctx.useCustomHelpers.setState({ helpers: [helper({ id: 'confirm-cancel', steps: '1. Only step.' })] });
  mockAskModel.mockResolvedValue('FINAL');
  const view = ctx.rtl.render(ctx.React.createElement(ctx.WorkflowsScreen));
  ctx.rtl.fireEvent.press(view.getByTestId('workflow-custom-confirm-cancel'));
  ctx.rtl.fireEvent.changeText(view.getByTestId('workflow-text'), 'input text');
  await ctx.rtl.act(async () => { ctx.rtl.fireEvent.press(view.getByTestId('workflow-start')); });
  const cancel = await view.findByTestId('workflow-cancel-confirm');
  expect(cancel.props.accessibilityState?.disabled).toBeFalsy();
  await ctx.rtl.act(async () => { ctx.rtl.fireEvent.press(cancel); await Promise.resolve(); });
  expect(ctx.useWorkflowRuns.getState().runs[0].status).toBe('cancelled');
  expect(ctx.useWorkflowRuns.getState().runs[0].ctx.note).toBeUndefined();
});

it('keeps the typed draft when history cannot be opened before the first checkpoint', async () => {
  const ctx = await openScreen();
  const storage = require('../../../src/workflows/historyStorage').workflowHistoryStorage;
  ctx.useCustomHelpers.setState({ helpers: [helper({ id: 'draft-keep', steps: '1. First.\n2. Second.' })] });
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const flush = jest.spyOn(storage, 'flush').mockRejectedValueOnce(new Error('history disk down'));
  const view = ctx.rtl.render(ctx.React.createElement(ctx.WorkflowsScreen));
  ctx.rtl.fireEvent.press(view.getByTestId('workflow-custom-draft-keep'));
  ctx.rtl.fireEvent.changeText(view.getByTestId('workflow-text'), 'My typed draft must stay');
  await ctx.rtl.act(async () => { ctx.rtl.fireEvent.press(view.getByTestId('workflow-start')); await Promise.resolve(); });
  expect(view.getByTestId('workflow-text').props.value).toBe('My typed draft must stay');
  expect(view.queryByTestId('workflow-stop')).toBeNull();
  expect(alert).toHaveBeenCalledWith('Could not do that', expect.stringMatching(/history disk down/));
  expect(ctx.useWorkflowRuns.getState().runs).toHaveLength(0);
  flush.mockRestore(); alert.mockRestore();
});

it('saves the keep-drafts choice in the helper editor and marks preview states honestly', async () => {
  const ctx = await openScreen();
  const view = ctx.rtl.render(ctx.React.createElement(ctx.WorkflowsScreen));
  ctx.rtl.fireEvent.press(view.getByTestId('helper-new'));
  ctx.rtl.fireEvent.changeText(view.getByTestId('helper-title'), 'Draft keeper');
  ctx.rtl.fireEvent.changeText(view.getByTestId('helper-steps'), '1. First.\n2. Second.');
  expect(view.getByTestId('helper-preview-step-0').props.children.join('')).toContain('[text-only]');
  expect(view.getByTestId('helper-text-only').props.children).toMatch(/Text-only instructions/);
  ctx.rtl.fireEvent(view.getByTestId('helper-keep-drafts'), 'valueChange', true);
  ctx.rtl.fireEvent.changeText(view.getByTestId('helper-steps'), Array.from({ length: 13 }, (_, i) => `${i + 1}. Step ${i + 1}.`).join('\n'));
  expect(view.getByTestId('helper-preview-ambiguous').props.children.join('')).toMatch(/bounded batches/);
  ctx.rtl.fireEvent.changeText(view.getByTestId('helper-steps'), '1. First.\n2. Second.');
  ctx.rtl.fireEvent.press(view.getByTestId('helper-save'));
  const saved = ctx.useCustomHelpers.getState().helpers[0];
  expect(saved.keepDrafts).toBe(true);
});

it('shows the approved output and saves the same content, with drafts only when chosen in the editor', async () => {
  const ctx = await openScreen();
  ctx.useCustomHelpers.setState({ helpers: [
    helper({ id: 'approve-ui', title: 'Approve UI', steps: '1. First.\n2. Second.' }),
    helper({ id: 'approve-drafts', title: 'Approve Drafts', steps: '1. First.\n2. Second.', keepDrafts: true }),
  ] });
  mockAskModel.mockResolvedValueOnce('EARLY').mockResolvedValueOnce('FINAL').mockResolvedValueOnce('EARLY').mockResolvedValueOnce('FINAL');
  const view = ctx.rtl.render(ctx.React.createElement(ctx.WorkflowsScreen));
  ctx.rtl.fireEvent.press(view.getByTestId('workflow-custom-approve-ui'));
  ctx.rtl.fireEvent.changeText(view.getByTestId('workflow-text'), 'input text');
  await ctx.rtl.act(async () => { ctx.rtl.fireEvent.press(view.getByTestId('workflow-start')); });
  expect(await view.findByTestId('workflow-confirm')).toBeTruthy();
  const approvedDefault = view.getByText('FINAL').props.children;
  await ctx.rtl.act(async () => { ctx.rtl.fireEvent.press(view.getByTestId('workflow-approve')); });
  expect(await view.findByTestId('workflow-save-note')).toBeTruthy();
  const defaultRun = ctx.useWorkflowRuns.getState().runs.find((r: { workflowId: string }) => r.workflowId === 'custom-approve-ui');
  expect(defaultRun.ctx.note).toBe(`# Approve UI\n\n${approvedDefault}\n`);
  expect(defaultRun.ctx.note).toBe('# Approve UI\n\nFINAL\n');
  view.unmount();

  const view2 = ctx.rtl.render(ctx.React.createElement(ctx.WorkflowsScreen));
  ctx.rtl.fireEvent.press(view2.getByTestId('workflow-custom-approve-drafts'));
  ctx.rtl.fireEvent.changeText(view2.getByTestId('workflow-text'), 'input text');
  await ctx.rtl.act(async () => { ctx.rtl.fireEvent.press(view2.getByTestId('workflow-start')); });
  expect(await view2.findByTestId('workflow-confirm')).toBeTruthy();
  const approvedDrafts = view2.getByText(/## Step 1/).props.children;
  expect(approvedDrafts).toBe('## Step 1\nEARLY\n\n## Step 2\nFINAL');
  await ctx.rtl.act(async () => { ctx.rtl.fireEvent.press(view2.getByTestId('workflow-approve')); });
  expect(await view2.findByTestId('workflow-save-note')).toBeTruthy();
  const draftsRun = ctx.useWorkflowRuns.getState().runs.find((r: { workflowId: string }) => r.workflowId === 'custom-approve-drafts');
  expect(draftsRun.ctx.note).toBe(`# Approve Drafts\n\n${approvedDrafts}\n`);
});

it('shows a failed category-rules save separately with a retry button on the finished run', async () => {
  const ctx = await openScreen();
  ctx.useWorkflowRuns.setState({
    runs: [{ id: 'rules-run', workflowId: 'custom-gone', step: 0, status: 'done', log: [], ctx: { note: '# Done' }, rulesError: 'rules disk down', rulesSaved: false }],
    rules: {},
  });
  const view = ctx.rtl.render(ctx.React.createElement(ctx.WorkflowsScreen));
  ctx.rtl.fireEvent.press(view.getByTestId('workflow-run-rules-run'));
  expect(view.getByTestId('workflow-rules-error')).toBeTruthy();
  expect(view.getByText(/The statement is saved, but the category rules were not saved: rules disk down/)).toBeTruthy();
  expect(view.getByTestId('workflow-retry-rules')).toBeTruthy();
});

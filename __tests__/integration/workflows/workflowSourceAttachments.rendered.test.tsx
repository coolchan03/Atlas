/**
 * Workflow input attachments (audit finding 15): file, shared-file and recording sources stay separate from typed
 * instructions, several fit together, and a cancelled picker or failed extraction keeps earlier inputs.
 */
import { Alert } from 'react-native';
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));
jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(),
  types: { allFiles: '*/*' },
  isErrorWithCode: (e: any) => !!e?.code,
  errorCodes: { OPERATION_CANCELED: 'OPERATION_CANCELED' },
}));
jest.mock('../../../src/services/documentService', () => ({
  documentService: { textFromPicked: jest.fn() },
}));
const mockAskModel = jest.fn();
const mockAskShaped = jest.fn();
jest.mock('../../../src/study/engine', () => ({
  askModel: (...args: unknown[]) => mockAskModel(...args),
  askShaped: (...args: unknown[]) => mockAskShaped(...args),
}));

const picker = () => require('@react-native-documents/picker') as { pick: jest.Mock };
const docs = () => require('../../../src/services/documentService').documentService as { textFromPicked: jest.Mock };

async function openScreen(routeParams?: Record<string, unknown>) {
  installNativeBoundary({ fs: true });
  const AsyncStorage = require('@react-native-async-storage/async-storage');
  await AsyncStorage.clear();
  mockAskModel.mockReset(); mockAskShaped.mockReset();
  mockAskModel.mockResolvedValue('DRAFT-RESULT');
  picker().pick.mockReset();
  docs().textFromPicked.mockReset();
  const rtl = requireRTL();
  const React = require('react');
  const { NavigationRouteContext } = require('@react-navigation/native');
  const { WorkflowsScreen } = require('../../../src/workflows/WorkflowsScreen');
  const { useWorkflowRuns } = require('../../../src/workflows/service');
  const { useCustomHelpers } = require('../../../src/workflows/customHelpers');
  const { useRecordings } = require('../../../src/atlasRecorder/store');
  useWorkflowRuns.setState({ runs: [], rules: {} });
  useCustomHelpers.setState({
    helpers: [{ id: 'source-demo', title: 'Source demo', summary: '', help: 'Add sources', createdAt: 1, steps: '1. Review everything and write the answer.' }],
  });
  useRecordings.setState({ recordings: [] });
  await useWorkflowRuns.persist.rehydrate().catch(() => undefined);
  const element = routeParams
    ? React.createElement(NavigationRouteContext.Provider, { value: { params: routeParams } }, React.createElement(WorkflowsScreen))
    : React.createElement(WorkflowsScreen);
  return { rtl, React, view: rtl.render(element), useWorkflowRuns, useRecordings };
}

it('keeps typed instructions and earlier sources after a failed extraction or a cancelled picker, then starts with all sources', async () => {
  const ctx = await openScreen();
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  ctx.rtl.fireEvent.press(ctx.view.getByTestId('workflow-custom-source-demo'));
  ctx.rtl.fireEvent.changeText(ctx.view.getByTestId('workflow-text'), 'Tailor my resume for this posting. NOTE: keep the finance example.');
  expect(ctx.view.getByTestId('workflow-start').props.accessibilityState?.disabled).toBe(false);

  picker().pick.mockResolvedValueOnce([{ uri: 'content://docs/resume', name: 'Resume.pdf' }]);
  docs().textFromPicked.mockResolvedValueOnce('RESUME-LAST-PAGE-ACHIEVEMENT');
  await ctx.rtl.act(async () => { ctx.rtl.fireEvent.press(ctx.view.getByTestId('workflow-add-file')); await Promise.resolve(); });
  expect(ctx.view.getByTestId('workflow-source-0').props.children.join('')).toMatch(/Resume\.pdf \(file/);
  expect(ctx.view.getByTestId('workflow-text').props.value).toBe('Tailor my resume for this posting. NOTE: keep the finance example.');

  picker().pick.mockResolvedValueOnce([{ uri: 'content://docs/posting', name: 'Posting.pdf' }]);
  docs().textFromPicked.mockRejectedValueOnce(new Error('This file is damaged.'));
  await ctx.rtl.act(async () => { ctx.rtl.fireEvent.press(ctx.view.getByTestId('workflow-add-file')); await Promise.resolve(); });
  await ctx.rtl.waitFor(() => expect(alert).toHaveBeenCalledWith('Could not do that', expect.stringMatching(/damaged/)));
  expect(ctx.view.queryByTestId('workflow-source-1')).toBeNull();
  expect(ctx.view.getByTestId('workflow-source-0').props.children.join('')).toMatch(/Resume\.pdf/);
  expect(ctx.view.getByTestId('workflow-text').props.value).toBe('Tailor my resume for this posting. NOTE: keep the finance example.');

  alert.mockClear();
  picker().pick.mockRejectedValueOnce({ code: 'OPERATION_CANCELED' });
  await ctx.rtl.act(async () => { ctx.rtl.fireEvent.press(ctx.view.getByTestId('workflow-add-file')); await Promise.resolve(); });
  expect(alert).not.toHaveBeenCalled();
  expect(ctx.view.getByTestId('workflow-source-0')).toBeTruthy();

  picker().pick.mockResolvedValueOnce([{ uri: 'content://docs/posting', name: 'Posting.txt' }]);
  docs().textFromPicked.mockResolvedValueOnce('POSTING-REQUIREMENT-STATEMENTS');
  await ctx.rtl.act(async () => { ctx.rtl.fireEvent.press(ctx.view.getByTestId('workflow-add-file')); await Promise.resolve(); });
  expect(ctx.view.getByTestId('workflow-source-1').props.children.join('')).toMatch(/Posting\.txt/);

  await ctx.rtl.act(async () => { ctx.rtl.fireEvent.press(ctx.view.getByTestId('workflow-start')); await Promise.resolve(); });
  await ctx.view.findByTestId('workflow-confirm');
  expect(mockAskModel).toHaveBeenCalledTimes(1);
  const prompt = mockAskModel.mock.calls[0][1] as string;
  expect(prompt).toContain('INSTRUCTIONS:\nTailor my resume for this posting. NOTE: keep the finance example.');
  expect(prompt).toContain('SOURCE 1 (Resume.pdf, file):\nRESUME-LAST-PAGE-ACHIEVEMENT');
  expect(prompt).toContain('SOURCE 2 (Posting.txt, file):\nPOSTING-REQUIREMENT-STATEMENTS');
  alert.mockRestore();
});

it('keeps a recording transcript as a source next to typed instructions', async () => {
  const ctx = await openScreen();
  await ctx.rtl.act(async () => {
    ctx.useRecordings.setState({ recordings: [{
      id: 'r1', title: 'Interview note', createdAt: '2026-12-28T10:00:00Z', durationSec: 20, audioPath: '/x.wav', status: 'done',
      utterances: [{ start: 0, end: 2, text: 'NOTE-FROM-RECORDING' }],
    }] as any });
  });
  ctx.rtl.fireEvent.press(ctx.view.getByTestId('workflow-meeting'));
  ctx.rtl.fireEvent.changeText(ctx.view.getByTestId('workflow-text'), 'Keep my typed meeting instructions.');
  ctx.rtl.fireEvent.press(ctx.view.getByTestId('workflow-rec-r1'));
  expect(ctx.view.getByTestId('workflow-source-0').props.children.join('')).toMatch(/Interview note \(recording/);
  expect(ctx.view.getByTestId('workflow-text').props.value).toBe('Keep my typed meeting instructions.');
  expect(ctx.view.getByTestId('workflow-field-title').props.value).toBe('Interview note');
  ctx.rtl.fireEvent.press(ctx.view.getByTestId('workflow-source-remove-0'));
  expect(ctx.view.queryByTestId('workflow-source-0')).toBeNull();
  expect(ctx.view.getByTestId('workflow-text').props.value).toBe('Keep my typed meeting instructions.');
});

it('adds an imported shared file as a source without replacing typed instructions', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const sharedFile = { uri: 'content://docs/invoice', mime: 'text/plain' };
  const ctx = await openScreen({ job: 'custom-source-demo', sharedFile });
  docs().textFromPicked.mockResolvedValueOnce('SHARED-INVOICE-TEXT');
  ctx.rtl.fireEvent.changeText(ctx.view.getByTestId('workflow-text'), 'Check this invoice against the posting.');
  await ctx.rtl.act(async () => { ctx.rtl.fireEvent.press(ctx.view.getByTestId('workflow-import-shared')); await Promise.resolve(); });
  expect(ctx.view.getByTestId('workflow-source-0').props.children.join('')).toMatch(/shared\.txt \(shared/);
  expect(ctx.view.getByTestId('workflow-text').props.value).toBe('Check this invoice against the posting.');
  expect(alert).not.toHaveBeenCalled();
  alert.mockRestore();
});

/**
 * Audit findings 16 and 17: choosing a resume for Resume Roast stays local unless the person makes it the default,
 * and a delayed saved draft never overwrites fresh typing or gets cleared before the session handoff succeeds.
 */
import { Alert } from 'react-native';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';
import { emptyResumeRoastIntake } from '../../src/roundtable/resumeRoast';
import { useResumeRoastIntake } from '../../src/roundtable/useResumeRoastIntake';
import { startResumeRoast } from '../../src/roundtable/roastStart';
import { formatById } from '../../src/roundtable/formats';
import { clearResumeRoastDraft, loadResumeRoastDraft, saveResumeRoastDraft } from '../../src/roundtable/resumeRoastDraft';
import { useResumeFiles } from '../../src/resume/resumeStore';

jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(), keepLocalCopy: jest.fn(),
  types: { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', plainText: 'text/plain' },
  isErrorWithCode: (e: any) => !!e?.code, errorCodes: { OPERATION_CANCELED: 'OPERATION_CANCELED' },
}));
jest.mock('../../src/services/tools/webSearchProviders', () => ({
  ...jest.requireActual('../../src/services/tools/webSearchProviders'),
  searchWeb: jest.fn(),
}));
jest.mock('../../src/roundtable/localModel', () => ({
  roundtableModelInfo: () => ({ mode: 'local', name: 'Test model', id: 'test-model' }),
  roundtableModelNote: () => 'Test model note.',
  createRoundtable: () => ({
    mode: 'local',
    ask: async () => 'Panel reply from the local model.',
    useModel: async () => undefined, modelUsed: () => 'test-model', restore: async () => undefined,
  }),
}));
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
}));

const RESUME_ONE = `Ada Lovelace
Data Analyst
ada@example.com | +1 555 0100

Experience
- Wrote 3 analyses that cut reporting time by 25%
- Led 4 analysts on data quality checks
- Built dashboards for Lakeside Health that saved 6 hours each week

Education
BSc Mathematics

Skills
Python, SQL, data analysis, reporting, dashboards, weekly reports`;
const RESUME_TWO = `${RESUME_ONE}\n- Sample resume kept only for this roast`;
const POSTING = 'Data Analyst at Lakeside Health\nPython, SQL, data analysis, reporting and dashboards for weekly reports.';
const NOW = new Date('2026-12-25T12:00:00Z').getTime();

const file = (id: string, name: string, text: string) => ({ id, kind: 'resume' as const, name, uri: `file:///${name}`, text, addedAt: 1 });

const roastInput = (overrides: Partial<Parameters<typeof startResumeRoast>[0]> = {}): Parameters<typeof startResumeRoast>[0] => ({
  format: formatById('resume-roast')!,
  topic: '',
  rounds: 2,
  notes: '',
  intake: { ...emptyResumeRoastIntake(), resumeId: 'r1', posting: POSTING },
  resumeFiles: [file('r1', 'Ada.pdf', RESUME_ONE)],
  jobs: [],
  aboutText: '',
  pictures: false,
  roleModels: {},
  answerLength: 'standard',
  roleThinking: {},
  research: false,
  clearDraft: jest.fn(),
  onStart: jest.fn(),
  ...overrides,
});

beforeEach(async () => {
  await AsyncStorage.clear();
  useResumeFiles.setState({ files: [], inUseId: null });
});

describe('finding 16: Resume Roast selection does not change the default resume', () => {
  it('keeps the default resume unchanged when choosing another resume, and changes it only with Make default', async () => {
    installNativeBoundary({ fs: true });
    const { useResumeFiles: resumeStore } = require('../../src/resume/resumeStore');
    await resumeStore.persist.rehydrate();
    resumeStore.setState({
      files: [file('r1', 'Ada.pdf', RESUME_ONE), file('r2', 'Sample.pdf', RESUME_TWO)],
      inUseId: 'r1',
    });
    const rtl = requireRTL();
    const React = require('react');
    const { RoundtableScreen } = require('../../src/roundtable/RoundtableScreen');
    const view = rtl.render(React.createElement(RoundtableScreen));
    rtl.fireEvent.press(view.getByTestId('roundtable-format-resume-roast'));
    await rtl.waitFor(() => expect(view.getByTestId('resume-roast-intake')).toBeTruthy());
    await rtl.waitFor(() => expect(view.getByTestId('resume-roast-resume-r1').props.accessibilityState.selected).toBe(true));

    // Choose the sample for this roast only.
    rtl.fireEvent.press(view.getByTestId('resume-roast-resume-r2'));
    await rtl.waitFor(() => expect(view.getByTestId('resume-roast-resume-r2').props.accessibilityState.selected).toBe(true));
    expect(view.getByTestId('resume-roast-resume-r1').props.accessibilityState.selected).toBe(false);
    expect(resumeStore.getState().inUseId).toBe('r1');
    expect(String(view.getByTestId('resume-roast-resume-note').props.children)).toContain('default resume for new applications stays the same');
    expect(view.getByTestId('resume-roast-make-default').props.accessibilityState.disabled).toBe(false);

    // Make default is the explicit action that changes the default for future applications.
    rtl.fireEvent.press(view.getByTestId('resume-roast-make-default'));
    await rtl.waitFor(() => expect(resumeStore.getState().inUseId).toBe('r2'));
    expect(view.getByTestId('resume-roast-make-default').props.accessibilityState.disabled).toBe(true);

    // A future application that has no resume chosen yet uses the default; before Make default it was still r1.
    const { newJob } = require('../../src/jobs/jobs');
    const { JobDetail } = require('../../src/jobs/JobDetail');
    const laterJob = newJob({ posting: POSTING, company: 'Lakeside Health', title: 'Data Analyst' }, NOW + 1);
    const laterDetail = rtl.render(React.createElement(JobDetail, { job: laterJob }));
    expect(laterDetail.getByTestId('job-resume-r2').props.accessibilityState.selected).toBe(true);
    laterDetail.unmount();
    view.unmount();
  }, 30000);

  it('attaching a new file selects it for the roast but keeps the current default resume', async () => {
    installNativeBoundary({ fs: true });
    const { useResumeFiles: resumeStore } = require('../../src/resume/resumeStore');
    await resumeStore.persist.rehydrate();
    resumeStore.setState({ files: [file('r1', 'Ada.pdf', RESUME_ONE)], inUseId: 'r1' });
    const picker = require('@react-native-documents/picker');
    picker.pick.mockReset();
    picker.keepLocalCopy.mockReset();
    picker.pick.mockResolvedValueOnce([{ uri: 'file:///phone/New_CV.pdf', name: 'New_CV.pdf', type: 'application/pdf', size: 900 }]);
    picker.keepLocalCopy.mockResolvedValueOnce([{ status: 'success', localUri: 'file:///docs/New_CV.pdf' }]);
    const { documentService } = require('../../src/services/documentService');
    const processSpy = jest.spyOn(documentService, 'processDocumentFromPath').mockResolvedValueOnce({
      id: 'd1', type: 'document', uri: 'file:///docs/New_CV.pdf', fileName: 'New_CV.pdf', textContent: RESUME_TWO,
    });
    const rtl = requireRTL();
    const React = require('react');
    const { RoundtableScreen } = require('../../src/roundtable/RoundtableScreen');
    const view = rtl.render(React.createElement(RoundtableScreen));
    rtl.fireEvent.press(view.getByTestId('roundtable-format-resume-roast'));
    await rtl.waitFor(() => expect(view.getByTestId('resume-roast-attach')).toBeTruthy());
    await rtl.waitFor(() => expect(view.getByTestId('resume-roast-resume-r1').props.accessibilityState.selected).toBe(true));
    await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('resume-roast-attach')); });
    await rtl.waitFor(() => expect(resumeStore.getState().files).toHaveLength(2));
    const addedId = resumeStore.getState().files.find((f: any) => f.id !== 'r1')!.id;
    await rtl.waitFor(() => expect(view.getByTestId(`resume-roast-resume-${addedId}`).props.accessibilityState.selected).toBe(true));
    expect(resumeStore.getState().inUseId).toBe('r1');
    processSpy.mockRestore();
    view.unmount();
  }, 30000);
});

describe('finding 17: delayed draft, failed start and quick reopen', () => {
  it('merges a late saved draft into untouched fields only and keeps fresh typing', async () => {
    let resolveLoad!: (value: string | null) => void;
    const pending = new Promise<string | null>((resolve) => { resolveLoad = resolve; });
    (AsyncStorage.getItem as jest.Mock).mockImplementationOnce(() => pending);
    const saved = {
      ...emptyResumeRoastIntake(), resumeId: 'r9', posting: 'Saved old posting text', pay: 'Saved pay band', location: 'Saved remote place', useProfile: true,
    };
    const { result } = renderHook(() => useResumeRoastIntake(true));
    act(() => { result.current.setIntake({ ...result.current.intake, posting: 'Fresh typed posting text' }); });
    await act(async () => {
      resolveLoad(JSON.stringify(saved));
      await Promise.resolve();
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.intake.location).toBe('Saved remote place'));
    expect(result.current.intake.posting).toBe('Fresh typed posting text');
    expect(result.current.intake.pay).toBe('Saved pay band');
    expect(result.current.intake.useProfile).toBe(true);
    await waitFor(async () => expect((await loadResumeRoastDraft())?.posting).toBe('Fresh typed posting text'));
  });

  it('does not clear the draft when validation fails or the handoff throws, and reports the failure', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const invalid = roastInput({ intake: { ...emptyResumeRoastIntake(), resumeId: 'r1', posting: 'short' } });
    startResumeRoast(invalid);
    expect(invalid.onStart).not.toHaveBeenCalled();
    expect(invalid.clearDraft).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledWith('Check the Resume roast details', expect.stringContaining('Paste the target job posting'));

    const failing = roastInput({ onStart: jest.fn(() => { throw new Error('storage unavailable'); }) });
    startResumeRoast(failing);
    expect(failing.onStart).toHaveBeenCalledTimes(1);
    expect(failing.clearDraft).not.toHaveBeenCalled();
    expect(alert).toHaveBeenLastCalledWith('Could not start the Resume roast', expect.stringContaining('storage unavailable'));
    alert.mockRestore();
  });

  it('clears the draft only after a successful handoff; a quick reopen starts from a clean intake', async () => {
    const before = roastInput();
    const order: string[] = [];
    const onStart = jest.fn(() => { order.push('onStart'); });
    const clearDraft = jest.fn(() => { order.push('clearDraft'); });
    startResumeRoast({ ...before, onStart, clearDraft });
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(clearDraft).toHaveBeenCalledTimes(1);
    expect(order).toEqual(['onStart', 'clearDraft']);
    const session = (onStart.mock.calls[0] as unknown as [any])[0];
    expect(session.topic).toBe('Data Analyst at Lakeside Health');
    expect(session.notes).toContain('RESUME ROAST INTAKE');

    // Quick reopen with the real hook + stored draft: a successful start clears it, so the reopened form is empty.
    useResumeFiles.setState({ files: [file('r1', 'Ada.pdf', RESUME_ONE)], inUseId: 'r1' });
    await saveResumeRoastDraft({ ...emptyResumeRoastIntake(), resumeId: 'r1', posting: 'Old stored posting' });
    const first = renderHook(() => useResumeRoastIntake(true));
    await waitFor(() => expect(first.result.current.intake.posting).toBe('Old stored posting'));
    const liveInput = roastInput({
      intake: first.result.current.intake, resumeFiles: first.result.current.resumeFiles,
      clearDraft: first.result.current.clearDraft, onStart: jest.fn(),
    });
    startResumeRoast(liveInput);
    await waitFor(async () => expect(await loadResumeRoastDraft()).toBeNull());
    first.unmount();
    expect(await loadResumeRoastDraft()).toBeNull();

    const second = renderHook(() => useResumeRoastIntake(true));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(second.result.current.intake.posting).toBe('');
    second.unmount();
    await clearResumeRoastDraft();
  });
});

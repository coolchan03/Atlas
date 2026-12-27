/** Resume Roast intake: choosing a saved resume, adding posting and dated evidence, then starting with local context. */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(), keepLocalCopy: jest.fn(),
  types: { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', plainText: 'text/plain' },
  isErrorWithCode: (e: any) => !!e?.code, errorCodes: { OPERATION_CANCELED: 'OPERATION_CANCELED' },
}));
jest.mock('../../src/services/tools/webSearchProviders', () => ({
  ...jest.requireActual('../../src/services/tools/webSearchProviders'),
  searchWeb: jest.fn(),
}));

const prompts: string[] = [];
jest.mock('../../src/roundtable/localModel', () => ({
  roundtableModelInfo: () => ({ mode: 'local', name: 'Test model', id: 'test-model' }),
  roundtableModelNote: () => 'Test model note.',
  createRoundtable: () => ({
    mode: 'local',
    ask: async (_system: string, user: string) => { prompts.push(user); return 'Panel reply from the local model.'; },
    useModel: async () => undefined, modelUsed: () => 'test-model', restore: async () => undefined,
  }),
}));
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
}));

const RESUME = `Ada Lovelace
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
const POSTING = 'Data Analyst at Lakeside Health\nPython, SQL, data analysis, reporting and dashboards for weekly reports.';

const mount = () => {
  installNativeBoundary({ fs: true });
  const { useResumeFiles } = require('../../src/resume/resumeStore');
  useResumeFiles.setState({
    files: [{ id: 'r1', kind: 'resume', name: 'Ada.pdf', uri: 'file:///Ada.pdf', text: RESUME, addedAt: 1 }],
    inUseId: 'r1',
  });
  const { useAboutMe, EMPTY_ABOUT } = require('../../src/stores/aboutMeStore');
  useAboutMe.setState({ about: { ...EMPTY_ABOUT, name: 'Secret Profile Name', work: 'Private employer' } });
  const { useJobs } = require('../../src/jobs/jobStore');
  useJobs.setState({
    jobs: [{
      id: 'job1', company: 'Lakeside Health', title: 'Data Analyst', posting: POSTING, stage: 'saved', notes: '',
      coverLetter: 'Dear hiring team, I am Ada and I would like to help with your weekly reports.',
      createdAt: 1, updatedAt: 1,
    }],
  });
  const { useRoundtables } = require('../../src/roundtable/store');
  useRoundtables.setState({ sessions: [] });
  const rtl = requireRTL();
  const React = require('react');
  const { RoundtableScreen } = require('../../src/roundtable/RoundtableScreen');
  return { rtl, view: rtl.render(React.createElement(RoundtableScreen)), useRoundtables };
};

it('selects a saved resume and cover letter, adds posting and dated evidence, and starts Resume Roast with local context only', async () => {
  prompts.length = 0;
  const { rtl, view, useRoundtables } = mount();
  rtl.fireEvent.press(view.getByTestId('roundtable-format-resume-roast'));
  await rtl.waitFor(() => expect(view.getByTestId('resume-roast-intake')).toBeTruthy());
  await rtl.waitFor(() => expect(view.getByTestId('resume-roast-resume-r1').props.accessibilityState.selected).toBe(true));

  rtl.fireEvent.press(view.getByTestId('resume-roast-cover-job1'));
  rtl.fireEvent.changeText(view.getByTestId('resume-roast-posting'), POSTING);
  rtl.fireEvent.changeText(view.getByTestId('resume-roast-employer-url'), 'https://lakeside.example/jobs/123');
  rtl.fireEvent.changeText(view.getByTestId('resume-roast-location'), 'Remote in the US');
  rtl.fireEvent.changeText(view.getByTestId('resume-roast-pay'), 'At least 62,000');
  rtl.fireEvent.press(view.getByTestId('resume-roast-level-mid-level'));

  await rtl.waitFor(() => expect(view.getByTestId('resume-roast-ats-summary').props.children).toBe('6 of 6 checks passed.'));
  expect(String(view.getByTestId('resume-roast-strengths').props.children)).toContain('Wrote 3 analyses that cut reporting time by 25%');

  rtl.fireEvent.press(view.getByTestId('resume-roast-evidence-add'));
  await rtl.waitFor(() => expect(view.getByTestId('resume-roast-evidence-error')).toBeTruthy());
  rtl.fireEvent.changeText(view.getByTestId('resume-roast-evidence-source'), 'Bureau of Labor Statistics');
  rtl.fireEvent.changeText(view.getByTestId('resume-roast-evidence-url'), 'https://www.bls.gov/ooh/');
  rtl.fireEvent.changeText(view.getByTestId('resume-roast-evidence-date'), '2026-12-01');
  rtl.fireEvent.press(view.getByTestId('resume-roast-cred-official'));
  rtl.fireEvent.changeText(view.getByTestId('resume-roast-evidence-note'), 'Occupational outlook');
  rtl.fireEvent.press(view.getByTestId('resume-roast-evidence-add'));
  await rtl.waitFor(() => expect(view.getByTestId('resume-roast-evidence-item-0')).toBeTruthy());

  rtl.fireEvent.press(view.getByTestId('roundtable-start'));
  await rtl.waitFor(() => expect(view.getByTestId('roundtable-run')).toBeTruthy(), { timeout: 8000 });
  await rtl.waitFor(() => expect(useRoundtables.getState().sessions.length).toBeGreaterThan(0), { timeout: 8000 });
  const saved = useRoundtables.getState().sessions[0];
  expect(saved.topic).toBe('Data Analyst at Lakeside Health');
  expect(saved.notes).toContain('RESUME ROAST INTAKE');
  expect(saved.notes).toContain('Target: Data Analyst at Lakeside Health');
  expect(saved.notes).toContain('Role level: Mid level');
  expect(saved.notes).toContain('Location constraint: Remote in the US');
  expect(saved.notes).toContain('Pay constraint: At least 62,000');
  expect(saved.notes).toContain('SELECTED RESUME: Ada.pdf');
  expect(saved.notes).toContain('COVER LETTER:\nDear hiring team, I am Ada');
  expect(saved.notes).toContain('6 of 6 checks passed.');
  expect(saved.notes).toContain('Bureau of Labor Statistics | date 2026-12-01 | Official data');
  expect(saved.notes).toContain('Never invent an employer, date, degree, certification, number, skill or credential');
  expect(saved.notes).not.toContain('Secret Profile Name');
  expect(saved.notes).not.toContain('Private employer');
  await rtl.waitFor(() => expect(prompts.length).toBeGreaterThan(0), { timeout: 8000 });
  expect(prompts[0]).toContain('RESUME ROAST INTAKE');
  expect(prompts[0]).not.toContain('Secret Profile Name');
  view.unmount();
}, 30000);

it('attaches a resume directly without leaving Resume Roast and restores the saved draft after remounting (F16)', async () => {
  installNativeBoundary({ fs: true });
  const { useResumeFiles } = require('../../src/resume/resumeStore');
  useResumeFiles.setState({ files: [], inUseId: null });
  const AsyncStorage = require('@react-native-async-storage/async-storage');
  await AsyncStorage.clear();
  const picker = require('@react-native-documents/picker');
  picker.pick.mockResolvedValueOnce([{ uri: 'file:///phone/Ada.pdf', name: 'Ada_Lovelace_CV.pdf', type: 'application/pdf', size: 900 }]);
  picker.keepLocalCopy.mockResolvedValueOnce([{ status: 'success', localUri: 'file:///docs/Ada_Lovelace_CV.pdf' }]);
  const { documentService } = require('../../src/services/documentService');
  jest.spyOn(documentService, 'processDocumentFromPath').mockResolvedValueOnce({
    id: 'd1', type: 'document', uri: 'file:///docs/Ada_Lovelace_CV.pdf', fileName: 'Ada_Lovelace_CV.pdf', textContent: RESUME,
  });
  const { useRoundtables } = require('../../src/roundtable/store');
  useRoundtables.setState({ sessions: [] });
  const rtl = requireRTL();
  const React = require('react');
  const { RoundtableScreen } = require('../../src/roundtable/RoundtableScreen');
  const first = rtl.render(React.createElement(RoundtableScreen));
  rtl.fireEvent.press(first.getByTestId('roundtable-format-resume-roast'));
  await rtl.waitFor(() => expect(first.getByTestId('resume-roast-attach')).toBeTruthy());
  expect(first.getByTestId('resume-roast-no-resume')).toBeTruthy();
  await rtl.act(async () => { rtl.fireEvent.press(first.getByTestId('resume-roast-attach')); });
  await rtl.waitFor(() => expect(useResumeFiles.getState().files).toHaveLength(1));
  const savedId = useResumeFiles.getState().files[0].id;
  expect(useResumeFiles.getState().files[0].kind).toBe('cv');
  await rtl.waitFor(() => expect(first.getByTestId(`resume-roast-resume-${savedId}`).props.accessibilityState.selected).toBe(true));
  expect(first.getByTestId('roundtable-setup')).toBeTruthy(); // stayed in the Roundtable setup
  rtl.fireEvent.changeText(first.getByTestId('resume-roast-posting'), POSTING);
  rtl.fireEvent.changeText(first.getByTestId('resume-roast-pay'), 'At least 62,000');
  rtl.fireEvent.press(first.getByTestId('resume-roast-level-mid-level'));
  await rtl.act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
  first.unmount();

  const second = rtl.render(React.createElement(RoundtableScreen));
  rtl.fireEvent.press(second.getByTestId('roundtable-format-resume-roast'));
  await rtl.waitFor(() => expect(second.getByTestId('resume-roast-posting').props.value).toBe(POSTING));
  expect(second.getByTestId('resume-roast-pay').props.value).toBe('At least 62,000');
  expect(second.getByTestId(`resume-roast-resume-${savedId}`).props.accessibilityState.selected).toBe(true);
  expect(second.getByTestId('resume-roast-level-mid-level').props.accessibilityState.selected).toBe(true);
  second.unmount();
}, 30000);

it('keeps live lookup off until opt-in, then adds only dated official or employer sources (F17)', async () => {
  installNativeBoundary({ fs: true });
  const AsyncStorage = require('@react-native-async-storage/async-storage');
  await AsyncStorage.clear();
  const { useResumeFiles } = require('../../src/resume/resumeStore');
  useResumeFiles.setState({ files: [{ id: 'r1', kind: 'resume', name: 'Ada.pdf', uri: 'file:///Ada.pdf', text: RESUME, addedAt: 1 }], inUseId: 'r1' });
  const { useRoundtables } = require('../../src/roundtable/store');
  useRoundtables.setState({ sessions: [] });
  const searchWeb = require('../../src/services/tools/webSearchProviders').searchWeb as jest.Mock;
  searchWeb.mockReset();
  searchWeb.mockResolvedValue({
    provider: 'meta', notes: [],
    results: [
      { title: 'BLS data analysts', url: 'https://www.bls.gov/ooh/data-analysts.htm', snippet: '' },
      { title: 'Indeed copy', url: 'https://www.indeed.com/viewjob?jk=1', snippet: '' },
      { title: 'Lakeside careers', url: 'https://boards.greenhouse.io/lakeside/jobs/123', snippet: '' },
    ],
  });
  const html = '<html><head><title>Data analysts</title><meta property="article:modified_time" content="2024-06-15T10:00:00Z"></head><body></body></html>';
  const fetchMock = jest.fn(async () => ({ ok: true, status: 200, headers: { get: () => null }, text: async () => html }));
  const originalFetch = global.fetch;
  (global as unknown as { fetch: unknown }).fetch = fetchMock;
  try {
    const rtl = requireRTL();
    const React = require('react');
    const { RoundtableScreen } = require('../../src/roundtable/RoundtableScreen');
    const view = rtl.render(React.createElement(RoundtableScreen));
    rtl.fireEvent.press(view.getByTestId('roundtable-format-resume-roast'));
    await rtl.waitFor(() => expect(view.getByTestId('resume-roast-intake')).toBeTruthy());
    await rtl.waitFor(() => expect(view.getByTestId('resume-roast-resume-r1').props.accessibilityState.selected).toBe(true));
    rtl.fireEvent.changeText(view.getByTestId('resume-roast-posting'), POSTING);
    rtl.fireEvent.changeText(view.getByTestId('resume-roast-location'), 'Remote in the US');
    rtl.fireEvent.changeText(view.getByTestId('resume-roast-industry'), 'Healthcare');
    rtl.fireEvent.changeText(view.getByTestId('resume-roast-employer-url'), 'https://boards.greenhouse.io/lakeside/jobs/123');
    rtl.fireEvent.press(view.getByTestId('resume-roast-level-mid-level'));
    expect(view.getByTestId('resume-roast-live-search').props.accessibilityState.disabled).toBe(true);
    rtl.fireEvent.press(view.getByTestId('resume-roast-live-search'));
    await rtl.act(async () => { await Promise.resolve(); });
    expect(searchWeb).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    rtl.fireEvent(view.getByTestId('resume-roast-live-consent'), 'valueChange', true);
    expect(view.getByTestId('resume-roast-live-search').props.accessibilityState.disabled).toBe(false);
    await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('resume-roast-live-search')); });
    await rtl.waitFor(() => expect(view.getByTestId('resume-roast-evidence-item-0')).toBeTruthy());
    expect(searchWeb).toHaveBeenCalledTimes(3);
    expect(searchWeb.mock.calls.some((call: unknown[]) => String(call[0]).includes('site:bls.gov'))).toBe(true);
    expect(searchWeb.mock.calls.some((call: unknown[]) => String(call[0]).includes('site:onetonline.org'))).toBe(true);
    expect(searchWeb.mock.calls.some((call: unknown[]) => String(call[0]).includes('site:boards.greenhouse.io'))).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls.some((call: unknown[]) => String(call[0]).includes('indeed'))).toBe(false);
    expect(rtl.within(view.getByTestId('resume-roast-evidence-item-0')).getByText('bls.gov — 2024-06-15 — Official data')).toBeTruthy();
    expect(rtl.within(view.getByTestId('resume-roast-evidence-item-1')).getByText('boards.greenhouse.io — 2024-06-15 — Employer or industry report')).toBeTruthy();
    expect(String(view.getByTestId('resume-roast-live-status').props.children)).toMatch(/^Found 2 dated sources\. Checked \d{4}-\d{2}-\d{2}\.$/);
    view.unmount();
  } finally {
    (global as unknown as { fetch: unknown }).fetch = originalFetch;
  }
}, 30000);

/** Job -> Resume Roast: the job posting, resume and cover letter arrive in the structured intake once, with no re-entry and no duplicate notes. */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

const prompts: string[] = [];
jest.mock('../../src/roundtable/localModel', () => ({
  roundtableModelInfo: () => ({ mode: 'local', name: 'Test model', id: 'test-model' }),
  roundtableModelNote: () => 'Test model note.',
  createRoundtable: () => ({
    mode: 'local',
    ask: async (_system: string, user: string) => { prompts.push(user); return 'Panel reply from the local model.'; },
    useModel: async () => undefined,
    modelUsed: () => 'test-model',
    restore: async () => undefined,
  }),
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
}));
const mockNavigate = jest.fn();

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
const COVER = 'Dear hiring team, I am Ada and I would like to help with your weekly reports.';
const BRIEF = 'Lakeside Health makes care apps for clinics.';

const count = (text: string, part: string): number => text.split(part).length - 1;

it('opens Resume Roast from a job with the intake filled, requires no retyping, and sends posting and resume once', async () => {
  prompts.length = 0;
  mockNavigate.mockReset();
  installNativeBoundary({ fs: true });
  const AsyncStorage = require('@react-native-async-storage/async-storage');
  await AsyncStorage.clear();
  const { newJob } = require('../../src/jobs/jobs');
  const { useJobs } = require('../../src/jobs/jobStore');
  const { useResumeFiles } = require('../../src/resume/resumeStore');
  const { useAboutMe, EMPTY_ABOUT } = require('../../src/stores/aboutMeStore');
  const { useRoundtables } = require('../../src/roundtable/store');
  useResumeFiles.setState({
    files: [{ id: 'r1', kind: 'resume', name: 'Ada.pdf', uri: 'file:///Ada.pdf', text: RESUME, addedAt: 1 }],
    inUseId: 'r1',
  });
  useAboutMe.setState({ about: { ...EMPTY_ABOUT } });
  const baseJob = newJob({ posting: POSTING, company: 'Lakeside Health', title: 'Data Analyst', link: 'https://lakeside.example/jobs/123' }, 1);
  const job = { ...baseJob, resumeId: 'r1', coverLetter: COVER, companyBrief: BRIEF, notes: 'Spoke to Dana in hiring.' };
  useJobs.setState({ jobs: [job] });
  useRoundtables.setState({ sessions: [] });

  const rtl = requireRTL();
  const React = require('react');
  const { JobDetail } = require('../../src/jobs/JobDetail');
  const detail = rtl.render(React.createElement(JobDetail, { job }));
  rtl.fireEvent.press(detail.getByTestId('job-roast'));
  expect(mockNavigate).toHaveBeenCalledWith('Roundtable', expect.objectContaining({ formatId: 'resume-roast' }));
  const params = mockNavigate.mock.calls.find((call) => call[0] === 'Roundtable')[1];
  expect(params.resumeRoastSeed).toEqual({
    resumeId: 'r1', coverLetterJobId: job.id, posting: POSTING, employerUrl: 'https://lakeside.example/jobs/123',
  });
  expect(params.notes).toContain(`ABOUT THE COMPANY:\n${BRIEF}`);
  expect(params.notes).toContain('JOB NOTES:\nSpoke to Dana in hiring.');
  expect(params.notes).not.toContain(POSTING);
  expect(params.notes).not.toContain(RESUME);
  detail.unmount();

  const { RoundtableScreen } = require('../../src/roundtable/RoundtableScreen');
  const { NavigationRouteContext } = require('@react-navigation/native');
  const view = rtl.render(
    React.createElement(NavigationRouteContext.Provider as never, { value: { params } },
      React.createElement(RoundtableScreen)),
  );
  await rtl.waitFor(() => expect(view.getByTestId('resume-roast-posting').props.value).toBe(POSTING));
  expect(view.getByTestId('resume-roast-resume-r1').props.accessibilityState.selected).toBe(true);
  expect(view.getByTestId(`resume-roast-cover-${job.id}`).props.accessibilityState.selected).toBe(true);
  expect(view.getByTestId('resume-roast-employer-url').props.value).toBe('https://lakeside.example/jobs/123');
  expect(view.getByTestId('roundtable-notes').props.value).toBe(`ABOUT THE COMPANY:\n${BRIEF}\n\nJOB NOTES:\nSpoke to Dana in hiring.`);
  expect(view.queryByTestId('resume-roast-need-resume')).toBeNull();

  // Start without typing the posting or picking the resume again.
  rtl.fireEvent.press(view.getByTestId('roundtable-start'));
  await rtl.waitFor(() => expect(view.getByTestId('roundtable-run')).toBeTruthy(), { timeout: 8000 });
  await rtl.waitFor(() => expect(useRoundtables.getState().sessions.length).toBeGreaterThan(0), { timeout: 8000 });
  const saved = useRoundtables.getState().sessions[0];
  expect(saved.topic).toBe('Data Analyst at Lakeside Health');
  expect(saved.notes).toContain('RESUME ROAST INTAKE');
  expect(saved.notes).toContain(`ABOUT THE COMPANY:\n${BRIEF}`);
  expect(count(saved.notes, POSTING)).toBe(1);
  expect(count(saved.notes, RESUME)).toBe(1);
  expect(count(saved.notes, COVER)).toBe(1);
  expect(saved.notes).not.toMatch(/^POSTING:/m);
  expect(saved.notes).not.toMatch(/^RESUME:/m);

  await rtl.waitFor(() => expect(prompts.length).toBeGreaterThan(0), { timeout: 8000 });
  expect(prompts[0]).toContain('RESUME ROAST INTAKE');
  expect(count(prompts[0], POSTING)).toBe(1);
  expect(count(prompts[0], RESUME)).toBe(1);
  expect(count(prompts[0], COVER)).toBe(1);
  view.unmount();
}, 30000);

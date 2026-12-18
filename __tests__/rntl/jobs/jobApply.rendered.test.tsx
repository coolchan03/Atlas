/** Apply to a job: the tailored resume asks what it cannot know first, then the person approves before the posting opens. */
jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { JobsScreen } from '../../../src/jobs/JobsScreen';
import { useJobs } from '../../../src/jobs/jobStore';
import { useResumeFiles } from '../../../src/resume/resumeStore';
import { completeSmallTask } from '../../../src/services/engines';
import { browserService } from '../../../src/services/browser/browserService';

const RESUME = 'Jo Smith\nBookkeeper\nExperience\n- Closed the books for a 40-person clinic';
const TAILORED = `# Jo Smith\n\n## Experience\n- Closed the books for a 40-person clinic in four days, using GAAP close steps\n- Built the month-end checklist used by three staff\n\n## Skills\nGAAP, month-end close, reconciliation, Excel, QuickBooks, payables`;

beforeEach(() => {
  useJobs.setState({ jobs: [] });
  useResumeFiles.setState({ files: [{ id: 'r1', kind: 'resume', name: 'Jo.pdf', uri: 'file:///jo.pdf', text: RESUME, addedAt: 1 }] });
  (completeSmallTask as jest.Mock)
    .mockResolvedValueOnce('# Jo Smith\n\n## Experience\n- Closed books\n[ask: How many years of GAAP experience do you have?]')
    .mockResolvedValue(TAILORED);
  jest.spyOn(browserService, 'open').mockResolvedValue({ url: 'https://jobs.example/apply', title: 'Apply', text: '', elements: [] });
  jest.spyOn(browserService, 'read').mockResolvedValue({ url: 'https://jobs.example/apply', title: 'Apply', text: '', elements: [] });
});

it('asks the question the resume cannot answer, prepares the tailored resume, and opens the posting only after approval', async () => {
  useJobs.setState({ jobs: [{ id: 'j1', company: 'Lakeside', title: 'Accountant', posting: 'Accountant at Lakeside', link: 'https://jobs.example/apply', stage: 'saved', notes: '', createdAt: 1, updatedAt: 1 }] });
  const screen = render(<JobsScreen />);
  fireEvent.press(screen.getByTestId('job-open-j1'));

  fireEvent.press(screen.getByTestId('job-prepare'));
  await waitFor(() => expect(screen.getByTestId('job-question-0')).toBeTruthy());
  expect(screen.getByText('How many years of GAAP experience do you have?')).toBeTruthy();

  fireEvent.changeText(screen.getByTestId('job-answer-0'), 'Two years');
  fireEvent.press(screen.getByTestId('job-prepare'));
  await waitFor(() => expect(screen.getByTestId('job-ready')).toBeTruthy());
  expect(useJobs.getState().jobs[0].packet?.answers['How many years of GAAP experience do you have?']).toBe('Two years');
  expect(useJobs.getState().jobs[0].resumeId).toBeTruthy();
  expect(JSON.stringify((completeSmallTask as jest.Mock).mock.calls[1][0])).toContain('Two years');

  const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.find((b) => b.text === 'Open and fill')?.onPress?.());
  expect(browserService.open).not.toHaveBeenCalled();
  fireEvent.press(screen.getByTestId('job-apply'));
  expect(alert).toHaveBeenCalledWith('Open the posting?', expect.stringContaining('never presses Submit'), expect.any(Array));
  await waitFor(() => expect(browserService.open).toHaveBeenCalledWith('https://jobs.example/apply', expect.any(Function)));
  alert.mockRestore();
});

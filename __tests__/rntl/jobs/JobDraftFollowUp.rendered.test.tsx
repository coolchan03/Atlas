jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
/**
 * On a job, the person can draft a follow-up. The app copies the draft and does not send it.
 */
import React from 'react';
import { Clipboard } from 'react-native';
import { render, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { JobDetail } from '../../../src/jobs/JobDetail';
import { newJob } from '../../../src/jobs/jobs';
import { useAboutMe, EMPTY_ABOUT } from '../../../src/stores/aboutMeStore';
import { resetStores } from '../../utils/testHelpers';

beforeEach(() => {
  resetStores();
  useAboutMe.setState({ about: { ...EMPTY_ABOUT, name: 'Sam' } });
});

it('copies a follow-up draft for the job and says nothing was sent', () => {
  const copy = jest.spyOn(Clipboard, 'setString').mockImplementation(() => undefined);
  const job = newJob({ company: 'Acme Care', title: 'Nurse', posting: 'Night shift' });
  render(<JobDetail job={job} />);
  fireEvent.press(screen.getByTestId('job-draft-follow-up'));
  expect(copy).toHaveBeenCalledWith(expect.stringContaining('Nurse'));
  expect(copy).toHaveBeenCalledWith(expect.stringContaining('Sam'));
  expect(screen.getByTestId('job-note').props.children).toBe('Draft copied. Read it and send it yourself. Nothing is sent from the app.');
  copy.mockRestore();
});

it('shows a tailored resume as a draft and saves nothing until the person chooses Save', async () => {
  const { completeSmallTask } = require('../../../src/services/engines');
  const { useResumeFiles } = require('../../../src/resume/resumeStore');
  const body = `# Sam Lee\n\n${'Night shift nurse with eight years on the ward. '.repeat(8)}`;
  (completeSmallTask as jest.Mock).mockResolvedValue(body);
  useResumeFiles.setState({ files: [{ id: 'r1', kind: 'resume', name: 'Resume.pdf', uri: 'x', text: 'Sam Lee resume text', createdAt: 1 }], inUseId: 'r1' });
  const job = newJob({ company: 'Acme Care', title: 'Nurse', posting: 'Night shift nurse wanted' });
  render(<JobDetail job={job} />);
  fireEvent.press(screen.getByTestId('job-tailor'));
  await waitFor(() => expect(screen.getByTestId('job-tailor-draft')).toBeTruthy());
  expect(useResumeFiles.getState().files).toHaveLength(1);
  fireEvent.press(screen.getByTestId('job-tailor-save'));
  await waitFor(() => expect(useResumeFiles.getState().files).toHaveLength(2));
});

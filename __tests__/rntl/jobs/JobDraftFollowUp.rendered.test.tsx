/**
 * On a job, the person can draft a follow-up. The app copies the draft and does not send it.
 */
import React from 'react';
import { Clipboard } from 'react-native';
import { render, fireEvent, screen } from '@testing-library/react-native';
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

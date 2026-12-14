jest.mock('../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }) }));
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { JobsScreen } from '../../src/jobs/JobsScreen';
import { useJobs } from '../../src/jobs/jobStore';
import { useResumeFiles } from '../../src/resume/resumeStore';

beforeEach(() => { useJobs.setState({ jobs: [] }); useResumeFiles.setState({ files: [] }); mockNavigate.mockClear(); });

it('saves a pasted posting, opens its kit and moves it to applied', () => {
  const screen = render(<JobsScreen />);
  expect(screen.getByTestId('jobs-empty')).toBeTruthy();
  fireEvent.changeText(screen.getByTestId('jobs-posting'), 'Staff Accountant at Lakeside Health\nGAAP');
  fireEvent.press(screen.getByTestId('jobs-save'));
  expect(screen.getByText('Staff Accountant at Lakeside Health')).toBeTruthy();
  expect(screen.getByTestId('job-no-resume')).toBeTruthy();
  fireEvent.press(screen.getByTestId('job-stage-applied'));
  expect(useJobs.getState().jobs[0].stage).toBe('applied');
  expect(screen.getByTestId('job-follow-up')).toBeTruthy();
});

it('opens a mock interview with the posting and resume as notes', () => {
  useResumeFiles.setState({ files: [{ id: 'r1', kind: 'resume', name: 'Jo.pdf', uri: 'file:///jo.pdf', text: 'Jo Smith\nBookkeeper', addedAt: 1 }] });
  const screen = render(<JobsScreen />);
  fireEvent.changeText(screen.getByTestId('jobs-posting'), 'Analyst at Acme\nSQL');
  fireEvent.press(screen.getByTestId('jobs-save'));
  fireEvent.press(screen.getByTestId('job-interview'));
  expect(mockNavigate).toHaveBeenCalledWith('Roundtable', expect.objectContaining({ formatId: 'mock-interview', topic: 'Analyst at Acme' }));
  expect(mockNavigate.mock.calls[0][1].notes).toContain('RESUME:\nJo Smith');
});

it('saves the chosen resume on the job, falls back to the first resume, and asks before removing the job', () => {
  const file = (id: string, name: string) => ({ id, kind: 'resume' as const, name, uri: `file:///${id}`, text: name, addedAt: 1 });
  useResumeFiles.setState({ files: [file('a', 'A.pdf'), file('b', 'B.pdf')] });
  const screen = render(<JobsScreen />);
  fireEvent.changeText(screen.getByTestId('jobs-posting'), 'Clerk at Birch\nExcel');
  fireEvent.press(screen.getByTestId('jobs-save'));
  expect(screen.getByTestId('job-resume-a').props.accessibilityState.selected).toBe(true);
  fireEvent.press(screen.getByTestId('job-resume-b'));
  expect(useJobs.getState().jobs[0].resumeId).toBe('b');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  fireEvent.press(screen.getByTestId('job-remove'));
  expect(alert).toHaveBeenCalledWith('Remove this job?', expect.any(String), expect.any(Array));
  expect(useJobs.getState().jobs).toHaveLength(1);
  alert.mockRestore();
});

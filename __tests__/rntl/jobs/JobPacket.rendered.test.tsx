/** The job application packet shows all page questions together and saves/refines answers for reuse. */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));
import { JobsScreen } from '../../../src/jobs/JobsScreen';
import { useJobs } from '../../../src/jobs/jobStore';
import { newJob } from '../../../src/jobs/jobs';
import { useJobAssistant } from '../../../src/jobs/assistant/assistantStore';
import { prepareApplicationPacketForJob } from '../../../src/jobs/assistant/applicationWorkflow';
import { pageBatchQuestion } from '../../../src/jobs/assistant/applicationPacket';
import { useResumeFiles } from '../../../src/resume/resumeStore';
import { EMPTY_ABOUT, useAboutMe } from '../../../src/stores/aboutMeStore';
import { EMPTY_PREFERENCES, useJobPreferences } from '../../../src/jobs/jobPreferences';

const NOW = Date.parse('2026-12-29T12:00:00Z');

beforeEach(() => {
  useJobs.setState({ jobs: [] });
  useJobAssistant.getState().reset();
  useResumeFiles.setState({
    files: [{ id: 'r1', kind: 'resume', name: 'Jordan.pdf', uri: 'file:///Jordan.pdf', text: 'Jordan Rivera\njordan@example.test\nStaff Accountant', addedAt: 1 }],
    inUseId: 'r1',
  });
  useAboutMe.setState({ about: { ...EMPTY_ABOUT, name: 'Jordan Rivera' } });
  useJobPreferences.setState({ preferences: EMPTY_PREFERENCES });
});

it('lists all page questions at once, saves the batch, and refines a reused answer', async () => {
  const job = {
    ...newJob({ posting: 'Staff Accountant at Northwind\nReconciliations', company: 'Northwind', title: 'Staff Accountant', link: 'https://jobs.example.com/apply' }, NOW),
    id: 'job-packet-1',
  };
  useJobs.setState({ jobs: [job] });
  const base = prepareApplicationPacketForJob(job, { now: NOW });
  const pageQuestions = [
    pageBatchQuestion('How did you hear about us?', { required: true, options: ['Job board', 'Friend'] }),
    pageBatchQuestion('What is your favorite color?', { required: true }),
  ];
  useJobAssistant.getState().setPacket(job.id, { ...base, pageQuestions, questions: [...base.questions, ...pageQuestions], status: 'needs_answers' });

  render(<JobsScreen />);
  fireEvent.press(screen.getByTestId(`job-open-${job.id}`));
  expect(screen.getByTestId('job-packet-question-0')).toBeTruthy();
  expect(screen.getByTestId('job-packet-question-1')).toBeTruthy();
  fireEvent.changeText(screen.getByTestId('job-packet-answer-0'), 'Job board');
  fireEvent.changeText(screen.getByTestId('job-packet-answer-1'), 'Blue');
  fireEvent.press(screen.getByTestId('job-packet-save'));

  await waitFor(() => expect(useJobAssistant.getState().answerBank.length).toBe(2));
  expect(useJobAssistant.getState().answerBank.map((entry) => entry.answer)).toEqual(expect.arrayContaining(['Job board', 'Blue']));
  await waitFor(() => expect(screen.queryByTestId('job-packet-question-0')).toBeNull());
  expect(screen.getByTestId('job-packet-saved-0')).toBeTruthy();
  expect(screen.getByTestId('job-packet-refined-0')).toBeTruthy();

  // Edit the newest saved answer and refine it for future forms.
  const targetText = screen.getByTestId('job-packet-refined-0').props.value as string;
  fireEvent.changeText(screen.getByTestId('job-packet-refined-0'), `${targetText} (refined)`);
  fireEvent.press(screen.getByTestId('job-packet-refine-0'));
  await waitFor(() => expect(useJobAssistant.getState().answerBank.some((entry) => (entry.refinedAnswer ?? '').includes('(refined)'))).toBe(true));
});

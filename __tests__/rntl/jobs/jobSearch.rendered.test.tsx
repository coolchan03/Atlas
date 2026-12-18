/** Find jobs on the Job applications screen: a short quiz gives job titles to search for, the listings found can be saved as jobs. */
jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { JobsScreen } from '../../../src/jobs/JobsScreen';
import { useJobs } from '../../../src/jobs/jobStore';
import { completeSmallTask } from '../../../src/services/engines';
import * as webSearch from '../../../src/services/tools/webSearchProviders';

beforeEach(() => {
  useJobs.setState({ jobs: [] });
  (completeSmallTask as jest.Mock).mockResolvedValue('Here are some titles:\n- Bookkeeper\n- Accounts Payable Clerk');
  jest.spyOn(webSearch, 'searchWeb').mockImplementation(async (q: string) => ({
    provider: 'test', notes: [],
    results: [{ title: `Listing for ${q}`, snippet: 'Close the books each month. Remote.', url: `https://jobs.example/${encodeURIComponent(q)}` }],
  }));
});

it('suggests titles from the quiz, searches for them and saves a listing as a job', async () => {
  const screen = render(<JobsScreen />);
  fireEvent.press(screen.getByTestId('jobs-find'));
  fireEvent.changeText(screen.getByTestId('jobs-quiz-positions'), 'bookkeeping');
  fireEvent.press(screen.getByTestId('jobs-quiz-place-remote'));
  fireEvent.press(screen.getByTestId('jobs-quiz-titles'));
  await waitFor(() => expect(screen.getByTestId('jobs-title-Bookkeeper')).toBeTruthy());
  expect(screen.getByTestId('jobs-title-Accounts Payable Clerk')).toBeTruthy();

  fireEvent.press(screen.getByTestId('jobs-search-go'));
  await waitFor(() => expect(screen.getByTestId('jobs-listing-0')).toBeTruthy());
  expect(webSearch.searchWeb).toHaveBeenCalledWith('Bookkeeper job remote', expect.any(Function));

  fireEvent.press(screen.getByTestId('jobs-listing-save-0'));
  const [job] = useJobs.getState().jobs;
  expect(job.title).toBe('Bookkeeper');
  expect(job.link).toContain('https://jobs.example/');
  expect(screen.getByTestId('jobs-listing-saved-0')).toBeTruthy();
});

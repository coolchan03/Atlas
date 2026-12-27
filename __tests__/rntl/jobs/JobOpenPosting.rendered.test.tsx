/** A saved job with a link opens the posting in the in-app browser from its kit. */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

const mockOpen = jest.fn(async () => ({ url: 'https://jobs.example.com/apply', title: 'Apply', text: '', elements: [] }));
jest.mock('../../../src/services/browser/browserService', () => ({
  browserService: { open: (...a: any[]) => mockOpen(...(a as [])) },
  normalizeBrowseUrl: (u: string) => u,
}));

import { JobsScreen } from '../../../src/jobs/JobsScreen';
import { useJobs } from '../../../src/jobs/jobStore';
import { newJob } from '../../../src/jobs/jobs';
import { resetStores } from '../../utils/testHelpers';

beforeEach(() => {
  resetStores();
  useJobs.setState({ jobs: [] });
  mockOpen.mockClear();
});

it('opens the posting link in the browser and says what to ask next', async () => {
  const job = newJob({ posting: 'Analyst at Northwind\nSQL', link: 'https://jobs.example.com/apply' });
  useJobs.setState({ jobs: [job] });
  const screen = render(<JobsScreen />);
  fireEvent.press(screen.getByTestId(`job-open-${job.id}`));
  fireEvent.press(screen.getByTestId('job-open-link'));
  await waitFor(() => expect(screen.getByTestId('job-note').props.children).toContain('Opened the posting in the browser'));
  expect(mockOpen).toHaveBeenCalledWith('https://jobs.example.com/apply', expect.any(Function));
});

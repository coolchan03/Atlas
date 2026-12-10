/** Resume tools as the person sees them: the tool runs from the registry dispatch, fills empty About me fields, and its result shows on a card. */
import React from 'react';
import { act, render } from '@testing-library/react-native';
import { executeToolCall } from '../../../src/services/tools/handlers';
import { ResumeResultCard } from '../../../src/resume/ResumeResultCard';
import { useResumeResult } from '../../../src/resume/resumeTools';
import { useAboutMe, EMPTY_ABOUT } from '../../../src/stores/aboutMeStore';

const RESUME = `Ada Lovelace
Analytical Engineer
Contact: ada@example.com

Experience
- Wrote the first published algorithm
- Led the translation team for 3 years

Education
Skills`;

beforeEach(() => {
  useAboutMe.setState({ about: { ...EMPTY_ABOUT } });
  useResumeResult.setState({ last: null });
});

test('fill about me from a resume, then review it; each result shows on the card', async () => {
  const screen = render(<ResumeResultCard />);

  const fill = await act(() => executeToolCall({ name: 'fill_about_from_resume', arguments: { text: RESUME } }));
  expect(fill.error).toBeUndefined();
  expect(useAboutMe.getState().about.name).toBe('Ada Lovelace');
  expect(useAboutMe.getState().about.work).toBe('Analytical Engineer');
  expect(screen.getByText('About me filled from the resume')).toBeTruthy();
  expect(screen.getByText('Name set: Ada Lovelace')).toBeTruthy();

  await act(() => executeToolCall({ name: 'review_resume', arguments: { text: RESUME } }));
  expect(screen.getByText('Resume review')).toBeTruthy();
  expect(screen.queryByText(/Missing section/)).toBeNull();
  expect(screen.getByText('Vague bullet, add a number: "Wrote the first published algorithm"')).toBeTruthy();
});

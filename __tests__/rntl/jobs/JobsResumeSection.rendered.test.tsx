/**
 * The Jobs screen shows the person's resume and CV at the top, the same card Resume tools uses.
 * Choosing one there sets the resume used for tools and new job kits, in one shared place.
 */
import React from 'react';
import { render, fireEvent, screen } from '@testing-library/react-native';
import { JobsScreen } from '../../../src/jobs/JobsScreen';
import { useResumeFiles } from '../../../src/resume/resumeStore';
import { resetStores } from '../../utils/testHelpers';

beforeEach(() => {
  resetStores();
  useResumeFiles.setState({
    files: [
      { id: 'r1', kind: 'resume', name: 'Resume.pdf', uri: 'file:///r1', text: 'resume text', addedAt: 1, changes: [] } as any,
      { id: 'r2', kind: 'cv', name: 'CV.pdf', uri: 'file:///r2', text: 'cv text', addedAt: 2, changes: [] } as any,
    ],
    inUseId: 'r1',
  });
});

it('shows the resume and CV on the Jobs screen and marks the one in use', () => {
  render(<JobsScreen />);
  expect(screen.getByTestId('resume-files')).toBeTruthy();
  expect(screen.getByText(/Resume: Resume\.pdf \(in use\)/)).toBeTruthy();
});

it('choosing a resume on Jobs changes the one in use for everything', () => {
  render(<JobsScreen />);
  fireEvent.press(screen.getByTestId('resume-use-r2'));
  expect(useResumeFiles.getState().inUseId).toBe('r2');
  expect(screen.getByText(/CV: CV\.pdf \(in use\)/)).toBeTruthy();
});

/**
 * On the Jobs screen the person says what they want from a job. Choices are kept on the device and survive a reopen.
 */
import React from 'react';
import { render, fireEvent, screen } from '@testing-library/react-native';
import { JobsScreen } from '../../../src/jobs/JobsScreen';
import { useJobPreferences, EMPTY_PREFERENCES, summarizeWorkStyle } from '../../../src/jobs/jobPreferences';
import { resetStores } from '../../utils/testHelpers';

beforeEach(() => {
  resetStores();
  useJobPreferences.setState({ preferences: EMPTY_PREFERENCES });
});

it('saves the roles, place and way of working the person types and taps', () => {
  render(<JobsScreen />);
  fireEvent.changeText(screen.getByTestId('job-pref-roles'), 'nurse');
  fireEvent.changeText(screen.getByTestId('job-pref-locations'), 'Leeds');
  fireEvent.press(screen.getByTestId('job-pref-remote'));
  const p = useJobPreferences.getState().preferences;
  expect(p.roles).toBe('nurse');
  expect(p.locations).toBe('Leeds');
  expect(p.places).toEqual(['remote']);
});

it('tells the person what to add when nothing is set, and clears on Clear', () => {
  render(<JobsScreen />);
  expect(screen.getByText('Add a role or a way of working to get matching roles.')).toBeTruthy();
  fireEvent.changeText(screen.getByTestId('job-pref-roles'), 'nurse');
  fireEvent.press(screen.getByTestId('job-pref-clear'));
  expect(useJobPreferences.getState().preferences).toEqual(EMPTY_PREFERENCES);
});

it('saves the way the person likes to work, one choice per trait', () => {
  render(<JobsScreen />);
  fireEvent.press(screen.getByTestId('job-style-people-alone'));
  fireEvent.press(screen.getByTestId('job-style-thinking-data'));
  expect(useJobPreferences.getState().preferences.workStyle).toEqual({ people: 'alone', thinking: 'data' });
  expect(screen.getByTestId('job-style-people-alone').props.accessibilityState.checked).toBe(true);
  expect(summarizeWorkStyle(useJobPreferences.getState().preferences.workStyle)).toEqual([
    'With people: Mostly alone',
    'Kind of work: Data and analysis',
  ]);
});

it('asks the next question the assistant needs, and changes it as the person answers', () => {
  render(<JobsScreen />);
  expect(screen.getByTestId('job-pref-next-question').props.children).toBe('What kind of work are you looking for? Give me one or two job titles, even rough ones.');
  fireEvent.changeText(screen.getByTestId('job-pref-roles'), 'nurse');
  expect(screen.getByTestId('job-pref-next-question').props.children).toBe('Would you rather work remote, hybrid, or on site? You can pick more than one.');
});

it('answers the assistant question with a tap on a choice, then asks the next one', () => {
  render(<JobsScreen />);
  fireEvent.changeText(screen.getByTestId('job-pref-roles'), 'nurse');
  fireEvent.press(screen.getByTestId('job-quiz-choice-remote'));
  expect(useJobPreferences.getState().preferences.places).toEqual(['remote']);
  expect(screen.getByTestId('job-pref-next-question').props.children).toBe('What is the lowest yearly pay you would accept? Leave it blank if you would rather not say.');
});

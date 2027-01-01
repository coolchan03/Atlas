import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { completeSmallTask } from '../../../src/services/engines';
import { RoleBenchmarkCard } from '../../../src/screens/ModelsScreen/RoleBenchmarkCard';
import { useRoleBenchmarks } from '../../../src/learning/roleBenchmarkStore';

jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));

beforeEach(() => {
  jest.clearAllMocks();
  useRoleBenchmarks.setState({ results: {}, measuring: null });
});

it('shows a header and reports a measurement failure instead of swallowing it', async () => {
  (completeSmallTask as jest.Mock).mockRejectedValue(new Error('The model is busy with a chat answer.'));
  const screen = render(<RoleBenchmarkCard />);
  expect(screen.getByRole('header', { name: 'Pass rate by role' })).toBeTruthy();
  fireEvent.press(screen.getByTestId('role-benchmark-measure'));
  await waitFor(() => expect(screen.getByTestId('role-benchmark-error')).toHaveTextContent('The model is busy with a chat answer.'));
  expect(screen.getByTestId('role-benchmark-error').props.accessibilityRole).toBe('alert');
  expect(screen.getByTestId('role-benchmark-measure').props.accessibilityState.disabled).toBe(false);
  // A failed model call must not be saved as a 0-of-5 score.
  expect(useRoleBenchmarks.getState().results.role).toBeUndefined();
  expect(screen.getByTestId('role-benchmark-role-rate')).toHaveTextContent('Not measured yet');
});

/**
 * The model screen's pass rate by role. Measure asks the text model each question (a fake at the model boundary)
 * and the card shows the graded pass rate, which is kept after a restart. Graded by the exam grader, not by the test.
 */
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { completeSmallTask } from '../../../src/services/engines';
import { RoleBenchmarkCard } from '../../../src/screens/ModelsScreen/RoleBenchmarkCard';
import { useRoleBenchmarks } from '../../../src/learning/roleBenchmarkStore';

jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));

// What the fake model says: right on the helper questions about minutes, water and plants, wrong on leap years and
// on the git question. Coding answers are right except the git one.
const fakeModel = async (messages: Array<{ content: string }>) => {
  const q = messages[0].content;
  if (q.includes('seconds')) return '60';
  if (q.includes('chemical formula')) return 'H2O';
  if (q.includes('capital of France')) return 'Lyon';
  if (q.includes('leap year')) return '365';
  if (q.includes('photosynthesis')) return 'Carbon dioxide.';
  if (q.includes('Array.prototype.map')) return 'It returns a new array.';
  if (q.includes('block-scoped')) return 'const';
  if (q.includes('JSON.parse')) return 'It throws a SyntaxError.';
  if (q.includes('binary search')) return 'O(log n), logarithmic.';
  if (q.includes('git command')) return 'git branch -m';
  return '';
};

beforeEach(() => {
  jest.clearAllMocks();
  useRoleBenchmarks.setState({ results: {}, measuring: null });
  (completeSmallTask as jest.Mock).mockImplementation(async (messages) => fakeModel(messages));
});

it('shows not measured, then measures each role and shows its pass rate', async () => {
  const screen = render(<RoleBenchmarkCard />);
  expect(screen.getByTestId('role-benchmark-role-rate').props.children).toBe('Not measured yet');

  fireEvent.press(screen.getByTestId('role-benchmark-measure'));

  await waitFor(() => expect(screen.getByTestId('role-benchmark-coding-rate').props.children).toBe('4 of 5 (80%)'));
  expect(screen.getByTestId('role-benchmark-role-rate').props.children).toBe('3 of 5 (60%)');
  expect(completeSmallTask).toHaveBeenCalledTimes(10);
});

it('keeps the last measured rate in the store, so it shows again after a restart', async () => {
  useRoleBenchmarks.setState({ results: { role: { correct: 2, total: 5, at: '2026-12-01T00:00:00.000Z' } } });
  const screen = render(<RoleBenchmarkCard />);
  expect(screen.getByTestId('role-benchmark-role-rate').props.children).toBe('2 of 5 (40%)');
});

/**
 * The exact-or-close wording setting: the toggle changes the stored setting, and the same typed answer is judged by it.
 */
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { StrictnessToggle } from '../../../src/study/StrictnessToggle';
import { useAnswerStrictness } from '../../../src/study/answerStrictnessStore';
import { check, type Exercise } from '../../../src/study/exercises';

beforeEach(() => useAnswerStrictness.setState({ strictness: 'strict' }));

it('switches between exact and close wording from the practice screen', () => {
  const screen = render(<StrictnessToggle />);
  expect(useAnswerStrictness.getState().strictness).toBe('strict');
  fireEvent.press(screen.getByTestId('practice-loose'));
  expect(useAnswerStrictness.getState().strictness).toBe('loose');
  fireEvent.press(screen.getByTestId('practice-strict'));
  expect(useAnswerStrictness.getState().strictness).toBe('strict');
});

it('judges the same typed answer differently under exact and close wording', () => {
  const ex = { id: 'q1', kind: 'short', prompt: 'Name the side of the equation that owes money.', keyTerms: ['liabilities'] } as unknown as Exercise;
  const typed = 'The liabilites side';
  expect(check(ex, typed, 'strict').correct).toBe(false);
  expect(check(ex, typed, 'loose').correct).toBe(true);
});

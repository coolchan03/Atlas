/** Mock exam history and review: safe dates, labelled retake/remove buttons and 48 dp tap targets. */
import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { AfterExam, ExamHistory } from '../../src/screens/ExamHistoryParts';

const colors = { text: '#111', primary: '#08f', textMuted: '#666', error: '#c00' } as any;

it('shows a safe date and labelled 48 dp actions for a result with a bad timestamp', () => {
  const onRetake = jest.fn();
  const onRemove = jest.fn();
  const view = render(
    <ExamHistory
      history={[{ id: 'old', at: Number.NaN, correct: 1, total: 2, unanswered: 0, byTopic: [], ids: [], wrong: [] } as any]}
      onRetake={onRetake}
      onRemove={onRemove}
      colors={colors}
    />,
  );

  expect(view.getByText('Unknown date: 1 of 2 (50%)')).toBeTruthy();
  expect(view.getByText('Past mock exams').props.accessibilityRole).toBe('header');
  const again = view.getByTestId('exam-again-old');
  const remove = view.getByTestId('exam-remove-old');
  expect(StyleSheet.flatten(again.props.style).minHeight).toBeGreaterThanOrEqual(48);
  expect(StyleSheet.flatten(remove.props.style).minHeight).toBeGreaterThanOrEqual(48);
  expect(again.props.accessibilityLabel).toContain('Unknown date');
  expect(remove.props.accessibilityLabel).toContain('Unknown date');
  fireEvent.press(again);
  fireEvent.press(remove);
  expect(onRetake).toHaveBeenCalledWith(expect.objectContaining({ id: 'old' }));
  expect(onRemove).toHaveBeenCalledWith('old');
});

it('gives each missed-question action its own label and a 48 dp target', () => {
  const exercise = { id: 'a', kind: 'calc' as const, topic: 'Tax', prompt: 'What is 1 + 1?', answer: 2 };
  const result = { wrong: ['a'], byTopic: [{ topic: 'Tax', correct: 0, total: 1 }] } as any;
  const view = render(
    <AfterExam
      result={result}
      bank={{ a: exercise as any }}
      given={{ a: 99 }}
      trend=""
      onAsk={jest.fn()}
      onWeakest={jest.fn()}
      onRetake={jest.fn()}
      colors={colors}
    />,
  );

  fireEvent.press(view.getByTestId('exam-answers'));
  const ask = view.getByTestId('exam-ask-a');
  expect(StyleSheet.flatten(ask.props.style).minHeight).toBeGreaterThanOrEqual(48);
  expect(ask.props.accessibilityLabel).toContain('What is 1 + 1?');
});

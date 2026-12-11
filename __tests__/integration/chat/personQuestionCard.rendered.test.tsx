/**
 * When a task asks the person something, the chat shows the question. Answering it, by button or by typing, resumes the task.
 */
import React from 'react';
import { render, fireEvent, act } from '@testing-library/react-native';
import { PersonQuestionCard } from '../../../src/components/PersonQuestionCard';
import { askPerson, usePersonQuestions } from '../../../src/services/tools/personTools';

beforeEach(() => usePersonQuestions.setState({ questions: [] }));

it('shows nothing when no task is waiting', () => {
  const screen = render(<PersonQuestionCard />);
  expect(screen.queryByTestId('person-question')).toBeNull();
});

it('answers a question with one of its buttons and resumes the task', async () => {
  const screen = render(<PersonQuestionCard />);
  let answer: Promise<string> | undefined;
  act(() => { answer = askPerson('Which account?', ['Cash', 'Bank']); });
  expect(screen.getByText('Which account?')).toBeTruthy();
  fireEvent.press(screen.getByTestId('person-answer-Bank'));
  await expect(answer).resolves.toBe('The person answered: Bank');
  expect(usePersonQuestions.getState().questions).toHaveLength(0);
});

it('takes a typed answer when the question has no options', async () => {
  const screen = render(<PersonQuestionCard />);
  let answer: Promise<string> | undefined;
  act(() => { answer = askPerson('What is the city?', []); });
  fireEvent.changeText(screen.getByTestId('person-answer-input'), '  Frankfurt ');
  fireEvent.press(screen.getByTestId('person-answer-send'));
  await expect(answer).resolves.toBe('The person answered: Frankfurt');
});

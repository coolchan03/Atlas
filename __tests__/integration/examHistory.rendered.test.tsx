/** A mock exam: flag and jump between questions, see the right answers to what was missed, keep the score, and sit it again. */
import React from 'react';
import { Clipboard } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { PracticeScreen } from '../../src/screens/PracticeScreen';
import { useExerciseStore } from '../../src/study/exercises';
import { mergeExercises } from '../../src/services/nearbySync/exerciseMerge';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
  useRoute: () => ({ params: { projectId: 'p1' } }),
}));

const calc = (id: string, topic: string, answer: number) => ({ id, kind: 'calc' as const, topic, prompt: `What is ${id}?`, answer });
const press = (id: string) => fireEvent.press(screen.getByTestId(id));
const exams = () => useExerciseStore.getState().exams ?? [];

beforeEach(() => useExerciseStore.setState({ exercises: {}, progress: {}, daily: {}, exams: [] }));

it('reviews a mock exam, keeps the score and sits the same paper again', () => {
  const copied = jest.spyOn(Clipboard, 'setString');
  act(() => { useExerciseStore.getState().addSet([calc('a', 'Tax', 1), calc('b', 'Audit', 2)]); });
  render(<PracticeScreen />);
  press('practice-mock-10');
  press('exam-flag');
  fireEvent.changeText(screen.getByTestId('practice-input'), '99');
  press('exam-next');
  expect(screen.getByTestId('exam-unfinished')).toHaveTextContent('1 blank, 1 flagged. Check the question list before you finish.');
  press('exam-list');
  press('exam-jump-1');
  expect(screen.getByTestId('practice-input').props.value).toBe('99');
  press('exam-jump-2');
  expect(screen.getByTestId('exam-clock')).toHaveTextContent(/Question 2 of 2, 1 answered/);
  press('exam-finish');
  expect(exams()).toHaveLength(1);
  expect(exams()[0]).toMatchObject({ correct: 0, total: 2, unanswered: 1, projectId: 'p1' });
  press('exam-answers');
  expect(screen.getByText('Your answer: 99')).toBeTruthy();
  expect(screen.getByText('Your answer: Left blank')).toBeTruthy();
  expect(screen.getAllByText(/^Right answer: [12]$/)).toHaveLength(2);
  press(`exam-ask-${exams()[0].wrong[0]}`);
  expect(mockNavigate).toHaveBeenCalledWith('Chat', expect.objectContaining({ projectId: 'p1', starter: expect.stringContaining('Right answer:') }));
  press('exam-copy');
  expect(copied.mock.calls[0][0]).toContain('Mock exam: 0 of 2 correct (0%)');

  press('exam-retake');
  expect(screen.getByTestId('exam-clock')).toHaveTextContent(/Question 1 of 2/);
  fireEvent.changeText(screen.getByTestId('practice-input'), String(screen.getByTestId('exam-prompt').props.children).includes('a?') ? '1' : '2');
  press('exam-next');
  press('exam-finish');
  expect(screen.getByTestId('exam-trend')).toHaveTextContent('Up 50 points from last time. Average of your last 2: 25%.');
  press('exam-done');
  expect(screen.getByTestId(`exam-past-${exams()[0].id}`)).toHaveTextContent(/1 of 2 \(50%\)/);
  press(`exam-remove-${exams()[1].id}`);
  expect(exams()).toHaveLength(1);
});

it('keeps both devices’ exam results when they sync', () => {
  const record = (id: string, at: number) => ({ id, at, correct: 1, total: 2, unanswered: 0, byTopic: [], ids: [], wrong: [] });
  const saved = (list: unknown[]) => JSON.stringify({ state: { exercises: {}, progress: {}, daily: {}, exams: list }, version: 0 });
  const merged = JSON.parse(mergeExercises(saved([record('phone', 1), record('both', 2)]), saved([record('laptop', 3), record('both', 2)])));
  expect(merged.state.exams.map((e: { id: string }) => e.id)).toEqual(['laptop', 'both', 'phone']);
});

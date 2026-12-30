/** Paste a Quizlet export on the Practice screen, add it, and study it as flashcards. */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { PracticeScreen } from '../../../src/screens/PracticeScreen';
import { useExerciseStore } from '../../../src/study/exercises';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ goBack: jest.fn() }), useRoute: () => ({ params: {} }) }));

it('turns a pasted set into a quiz and flashcards', () => {
  useExerciseStore.setState({ exercises: {}, progress: {} });
  render(<PracticeScreen />);
  fireEvent.press(screen.getByTestId('practice-import-set'));
  fireEvent.changeText(screen.getByTestId('import-set-text'), 'asset\tsomething owned\nliability\tsomething owed\nequity\towner share\nrevenue\tmoney earned');
  expect(screen.getByTestId('import-set-read')).toHaveTextContent('Read 4 terms.');
  fireEvent.press(screen.getByTestId('import-set-add'));
  expect(Object.values(useExerciseStore.getState().exercises).map((e) => e.kind)).toEqual(['mcq', 'mcq', 'mcq', 'mcq']);

  fireEvent.press(screen.getByTestId('cards-all'));
  fireEvent.press(screen.getByTestId('card'));
  expect(screen.getByTestId('card-answer')).toBeTruthy();
});

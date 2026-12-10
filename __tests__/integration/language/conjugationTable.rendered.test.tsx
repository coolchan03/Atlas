/**
 * A verb in a German lesson opens its conjugation table: the learner writes every form, a wrong
 * cell is reported with the answer, and a fresh table checked with every form right is marked right.
 */
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';

const mockNav = { navigate: jest.fn(), goBack: jest.fn() };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNav,
  useRoute: () => ({ params: { unitId: 'verbs-de' } }),
}));

// The lesson is the verb table alone: the plan of the other exercises is not under test here.
jest.mock('../../../src/language/lessons', () => ({
  ...jest.requireActual('../../../src/language/lessons'),
  buildLesson: jest.fn(() => []),
}));

import { LessonScreen } from '../../../src/language/LessonScreen';
import { languageService } from '../../../src/language/languageService';
import { useLanguage } from '../../../src/language/store';
import { cellsOf, verbTable } from '../../../src/language/conjugationTables';

const words = [{ en: 'to eat', t: 'essen' }, { en: 'the bread', t: 'das Brot' }];

beforeEach(() => {
  useLanguage.setState({ language: 'de-DE', level: 1, content: {}, progress: {}, xp: 0, streak: { day: '', count: 0 }, listening: {}, myWords: {}, tips: {}, memory: {} });
  jest.spyOn(languageService, 'unitWords').mockResolvedValue(words);
  jest.spyOn(languageService, 'canSpeak').mockResolvedValue(false);
  jest.spyOn(languageService, 'tipFor').mockReturnValue('');
  jest.spyOn(languageService, 'savedLesson').mockReturnValue(undefined);
});

it('opens the verb table, marks a wrong form, then a table with every form right', async () => {
  const expected = cellsOf(verbTable('eat', 'de-DE')!);
  const screen = render(<LessonScreen />);

  // The table for "to eat" is on screen, with a box for each of the 18 forms.
  await waitFor(() => expect(screen.getByTestId('conjugation-practice')).toBeTruthy());
  expect(screen.getByText('Write the forms of "to eat" in German')).toBeTruthy();
  expect(screen.getByLabelText('I, Present')).toBeTruthy();

  // One form wrong ("isst" for "esse"): the check says so and gives the answer.
  expected.forEach((cell, i) => fireEvent.changeText(screen.getByTestId(`conjugation-cell-${i}`), i === 0 ? 'isst' : cell));
  fireEvent.press(screen.getByTestId('lesson-check'));
  expect(screen.getByTestId('lesson-feedback').props.children).toMatch(/^Not quite\. Answer: esse \/ aß/);
  fireEvent.press(screen.getByTestId('lesson-continue'));

  // A missed table comes back once more, with every form to write again.
  await waitFor(() => expect(screen.getByTestId('lesson-again')).toBeTruthy());
  expect(screen.getByTestId('conjugation-cell-0').props.value).toBe('');
  expected.forEach((cell, i) => fireEvent.changeText(screen.getByTestId(`conjugation-cell-${i}`), cell));
  fireEvent.press(screen.getByTestId('lesson-check'));
  expect(screen.getByTestId('lesson-feedback').props.children).toBe('Right.');
  fireEvent.press(screen.getByTestId('lesson-continue'));
  await waitFor(() => expect(screen.getByTestId('lesson-done')).toBeTruthy());
});

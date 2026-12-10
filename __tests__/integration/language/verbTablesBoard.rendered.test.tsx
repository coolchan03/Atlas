/**
 * The learn-a-language board opens a verb table: the learner picks a verb, writes every form in
 * the same table a lesson gives, and the check reads it the way a lesson does.
 */
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';

const mockNav = { navigate: jest.fn(), goBack: jest.fn() };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNav,
  useRoute: () => ({ params: {} }),
}));

import { LanguageScreen } from '../../../src/language/LanguageScreen';
import { useLanguage } from '../../../src/language/store';
import { cellsOf, tabledGlosses, verbTable } from '../../../src/language/conjugationTables';

beforeEach(() => useLanguage.setState({
  language: 'de-DE', level: 1, content: {}, progress: {}, xp: 0, streak: { day: '', count: 0 }, listening: {}, myWords: {}, tips: {}, memory: {},
}));

it('opens the verb tables from the board, and a chosen verb is checked like a lesson table', () => {
  const screen = render(<LanguageScreen />);

  // The board has an entry that says how many verbs it keeps for the language.
  fireEvent.press(screen.getByTestId('verb-tables-toggle'));
  expect(screen.getByText(`Verb tables`, { exact: false })).toBeTruthy();
  expect(tabledGlosses('de-DE').length).toBeGreaterThanOrEqual(14);

  // Pick a verb added beyond the four lesson verbs: "to speak".
  fireEvent.press(screen.getByTestId('verb-table-select'));
  fireEvent.press(screen.getByTestId('verb-table-select-speak'));
  expect(screen.getByText('Write the forms of "to speak" in German')).toBeTruthy();
  expect(screen.getByLabelText('I, Present')).toBeTruthy();

  // Every form written as the table has them: the check says so.
  const expected = cellsOf(verbTable('speak', 'de-DE')!);
  expected.forEach((cell, i) => fireEvent.changeText(screen.getByTestId(`conjugation-cell-${i}`), cell));
  fireEvent.press(screen.getByTestId('verb-table-check'));
  expect(screen.getByTestId('verb-table-feedback').props.children).toBe('Right.');

  // Try again clears the table, and a wrong form is reported with the answer.
  fireEvent.press(screen.getByTestId('verb-table-again'));
  expect(screen.getByTestId('conjugation-cell-0').props.value).toBe('');
  expected.forEach((cell, i) => fireEvent.changeText(screen.getByTestId(`conjugation-cell-${i}`), i === 0 ? 'sprech' : cell));
  fireEvent.press(screen.getByTestId('verb-table-check'));
  expect(screen.getByTestId('verb-table-feedback').props.children).toBe(`Not quite. Answer: ${expected.join(' / ')}`);
});

import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { GameSheetsScreen } from '../../src/game/GameSheetsScreen';
import { useGameSheets } from '../../src/game/sheetStore';
import { withHp } from '../../src/game/SheetEditor';
import { newSheet } from '../../src/game/sheet';
import { modifierOf } from '../../src/game/DiceTray';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ goBack: jest.fn() }) }));

beforeEach(() => useGameSheets.setState({ sheets: [] }));

it('keeps hit points between 0 and the maximum', () => {
  const s = newSheet('Keep', 'Ash', 10);
  expect(withHp(s, 15).hp).toBe(10);
  expect(withHp(s, -3).hp).toBe(0);
  expect(withHp(s, 8, 5)).toMatchObject({ hp: 5, maxHp: 5 });
  expect(modifierOf('-2')).toBe(-2);
  expect(modifierOf('x')).toBe(0);
});

it('adds a game, changes its hit points and rolls a die', () => {
  const screen = render(<GameSheetsScreen />);
  expect(screen.getByTestId('sheets-empty')).toBeTruthy();
  fireEvent.changeText(screen.getByTestId('new-game-name'), 'Sunken Keep');
  fireEvent.press(screen.getByTestId('new-game-add'));
  expect(screen.getByTestId('sheet-hp').props.children).toBe('10 / 10');
  fireEvent.press(screen.getByText('-5'));
  expect(useGameSheets.getState().sheets[0].hp).toBe(5);
  fireEvent.changeText(screen.getByTestId('sheet-add-items'), 'Rope');
  fireEvent(screen.getByTestId('sheet-add-items'), 'submitEditing');
  expect(useGameSheets.getState().sheets[0].items).toEqual(['Rope']);
  fireEvent.press(screen.getByTestId('roll-d20'));
  expect(String(screen.getByTestId('dice-latest').props.children)).toMatch(/^1d20: rolls \d+/);
});

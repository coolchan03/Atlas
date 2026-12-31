/** On a tablet or PC the screen is two panes side by side; turning or folding the device keeps what was being typed. */
import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { PeopleScreen } from '../../src/crm/PeopleScreen';
import { PracticeScreen } from '../../src/practice/PracticeScreen';

const resize = (node: any, width: number) => fireEvent(node, 'layout', { nativeEvent: { layout: { width, height: 800 } } });
const row = (node: any) => StyleSheet.flatten(node.props.contentContainerStyle)?.flexDirection === 'row';

it('puts the two panes side by side on a wide window and keeps the half typed name', () => {
  const view = render(<PeopleScreen />);
  resize(view.getByTestId('people-screen'), 390);
  expect(row(view.getByTestId('people-screen'))).toBe(false);
  fireEvent.changeText(view.getByTestId('people-name'), 'Ada Lov');

  resize(view.getByTestId('people-screen'), 1180);
  expect(row(view.getByTestId('people-screen'))).toBe(true);
  expect(view.getByTestId('people-screen-side').props.scrollEnabled).toBe(true);
  expect(view.getByTestId('people-name').props.value).toBe('Ada Lov');
});

it('lists the practice sections down the side on a tablet', () => {
  const view = render(<PracticeScreen />);
  resize(view.getByTestId('practice-screen'), 834);
  const side = view.getByTestId('practice-screen-side');
  expect(StyleSheet.flatten(side.props.style).width).toBe(200);
  fireEvent.press(view.getByTestId('practice-tab-deadlines'));
  expect(view.getByTestId('practice-tab-deadlines').props.accessibilityState.selected).toBe(true);
});

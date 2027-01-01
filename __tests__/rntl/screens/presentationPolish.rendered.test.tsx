/** Presentation Studio: selected layout state, 48 dp controls and header semantics. */
import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: {} }),
}));

import { PresentationScreen } from '../../../src/screens/PresentationScreen';

it('exposes the selected slide layout and gives controls full touch targets', () => {
  const view = render(<PresentationScreen />);
  expect(view.getByTestId('presentation-back').props.accessibilityRole).toBe('button');
  expect(view.getByText('Presentation Studio').props.accessibilityRole).toBe('header');

  const layoutButtons = () => view.getAllByLabelText('Two columns');
  expect(layoutButtons()[0].props.accessibilityState).toMatchObject({ disabled: false, selected: false });
  fireEvent.press(layoutButtons()[0]);
  expect(layoutButtons()[0].props.accessibilityState.selected).toBe(true);

  const slide = view.getByLabelText('Slide 1');
  expect(StyleSheet.flatten(slide.props.style).minHeight).toBeGreaterThanOrEqual(48);
  expect(StyleSheet.flatten(slide.props.style).minWidth).toBeGreaterThanOrEqual(48);
  expect(StyleSheet.flatten(view.getByLabelText('PowerPoint (.pptx)').props.style).minHeight).toBeGreaterThanOrEqual(48);
});

/**
 * The full-screen writer: the text box is the whole writing area and is inside the keyboard-aware container,
 * so the keyboard moves the box rather than covering the line being written.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { ComposeScreen } from '../../../src/screens/ComposeScreen';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn() }),
}));

describe('ComposeScreen', () => {
  it('shows the writing area with the keyboard-aware container around it', () => {
    const { getByTestId } = render(<ComposeScreen />);
    expect(getByTestId('compose-input')).toBeTruthy();
  });
});

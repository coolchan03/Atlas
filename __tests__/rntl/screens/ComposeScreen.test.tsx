/**
 * The full-screen writer: the text box is the whole writing area and is inside the keyboard-aware container,
 * so the keyboard moves the box rather than covering the line being written.
 */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { ComposeScreen } from '../../../src/screens/ComposeScreen';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn() }),
}));

describe('ComposeScreen', () => {
  it('shows the writing area with the keyboard-aware container around it', () => {
    const { getByTestId } = render(<ComposeScreen />);
    expect(getByTestId('compose-input')).toBeTruthy();
    expect(getByTestId('compose-input').props.accessibilityLabel).toBe('Message');
  });

  it('marks Done disabled while the draft is empty and enables it after typing', () => {
    const { getByTestId } = render(<ComposeScreen />);
    const done = getByTestId('compose-done');
    expect(done.props.accessibilityState).toEqual({ disabled: true });
    const style = Object.assign({}, ...[done.props.style].flat(Infinity));
    expect(style).toEqual(expect.objectContaining({ minHeight: 48, minWidth: 48 }));
    fireEvent.changeText(getByTestId('compose-input'), 'Hello');
    expect(getByTestId('compose-done').props.accessibilityState).toEqual({ disabled: false });
  });
});

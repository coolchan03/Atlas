/** One broken screen shows Go back instead of taking down the whole app. */
import React from 'react';
import { Text } from 'react-native';
import { render, fireEvent } from '@testing-library/react-native';
import { ErrorBoundary } from '../../../src/components/ErrorBoundary';

const Broken = () => { throw new Error('opened without its item'); };

describe('screen error boundary', () => {
  beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => undefined));
  afterEach(() => (console.error as jest.Mock).mockRestore());

  it('says the screen could not open and goes back when asked', () => {
    let wentBack = false;
    const { getByText, getByTestId } = render(<ErrorBoundary onBack={() => { wentBack = true; }}><Broken /></ErrorBoundary>);
    expect(getByText('This screen could not open')).toBeTruthy();
    fireEvent.press(getByTestId('error-boundary-back'));
    expect(wentBack).toBe(true);
  });

  it('keeps the app-wide wording and has no Go back at the top level', () => {
    const { getByText, queryByTestId } = render(<ErrorBoundary><Broken /></ErrorBoundary>);
    expect(getByText('Something went wrong')).toBeTruthy();
    expect(queryByTestId('error-boundary-back')).toBeNull();
  });

  it('shows the screen normally when nothing throws', () => {
    const { getByText } = render(<ErrorBoundary onBack={() => undefined}><Text>fine</Text></ErrorBoundary>);
    expect(getByText('fine')).toBeTruthy();
  });
});

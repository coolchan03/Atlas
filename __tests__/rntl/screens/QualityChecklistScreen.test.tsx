import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QualityChecklistScreen } from '../../../src/screens/QualityChecklistScreen';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
  removeItem: jest.fn(async () => undefined),
}));

describe('QualityChecklistScreen', () => {
  const store: Record<string, string> = {};

  beforeEach(() => {
    for (const k of Object.keys(store)) delete store[k];
    (AsyncStorage.getItem as jest.Mock).mockImplementation(async (k: string) => store[k] ?? null);
    (AsyncStorage.setItem as jest.Mock).mockImplementation(async (k: string, v: string) => {
      store[k] = v;
    });
  });

  it('loads and toggles a checklist item', async () => {
    const { getByTestId } = render(<QualityChecklistScreen />);
    await waitFor(() => expect(getByTestId('quality-check-npu-text-q40')).toBeTruthy());
    fireEvent.press(getByTestId('quality-check-npu-text-q40'));
    await waitFor(() => expect(AsyncStorage.setItem).toHaveBeenCalled());
  });

  it('resets the checklist', async () => {
    const { getByTestId } = render(<QualityChecklistScreen />);
    await waitFor(() => expect(getByTestId('quality-check-reset')).toBeTruthy());
    fireEvent.press(getByTestId('quality-check-reset'));
    await waitFor(() => expect(AsyncStorage.setItem).toHaveBeenCalled());
  });
});

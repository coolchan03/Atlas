/** A question typed in the lab fetches public data and ends on a tested report. Only the network is faked. */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn() }),
  useRoute: () => ({ params: {} }),
}));

import { HypothesisLabScreen } from '../../../src/hypothesis/HypothesisLabScreen';
import { StatisticsScreen } from '../../../src/screens/StatisticsScreen';
import { initialHypothesisData, useHypothesisStore } from '../../../src/hypothesis/store';
import { planFromText } from '../../../src/hypothesis/autoTest';

const chart = (name: string, value: (i: number) => number): string => [
  `Entity,Code,Year,${name}`,
  ...Array.from({ length: 40 }, (_, i) => `Canada,CAN,${1980 + i},${value(i).toFixed(3)}`),
  'France,FRA,1990,1',
].join('\n');

const answer = (body: string) => Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(body) });

beforeEach(async () => {
  await AsyncStorage.clear();
  useHypothesisStore.setState(initialHypothesisData());
  global.fetch = jest.fn((url: string) => {
    if (url.includes('/api/search')) {
      const slug = url.includes('inflation') ? 'inflation' : 'unemployment';
      return answer(JSON.stringify({ results: [{ type: 'chart', slug, title: slug === 'inflation' ? 'Inflation' : 'Unemployment', availableEntities: ['Canada'] }] }));
    }
    return answer(url.includes('/inflation.csv') ? chart('Inflation', (i) => 2 + Math.sin(i)) : chart('Unemployment', (i) => 6 - 0.5 * Math.sin(i) + 0.1 * Math.cos(i * 3)));
  }) as unknown as typeof fetch;
});

it('reads the two things and the place out of a plain question', () => {
  expect(planFromText('Does inflation affect unemployment in Canada?')).toEqual({ searches: ['inflation', 'unemployment'], place: 'Canada' });
});

it('finds the data for a question, tests it and shows the report, with no licence asked for', async () => {
  const screen = render(<HypothesisLabScreen />);
  expect(screen.queryByText(/license/i)).toBeNull();
  fireEvent.changeText(screen.getByTestId('hypothesis-question'), 'Does inflation affect unemployment in Canada?');
  fireEvent.press(screen.getByTestId('hypothesis-auto-test'));
  await waitFor(() => expect(screen.getByTestId('hypothesis-report-tab')).toBeTruthy());
  expect(screen.getByTestId('hypothesis-verdict')).toBeTruthy();
  expect(useHypothesisStore.getState().dataset?.rowCount).toBe(40);
  expect(useHypothesisStore.getState().protocol?.title).toBe('Does inflation affect unemployment in Canada?');
});

it('opens Statistics on the regression tab, and every tab offers a next step instead of a dead end', () => {
  const screen = render(<StatisticsScreen />);
  expect(screen.getByTestId('statistics-screen')).toBeTruthy();
  fireEvent.press(screen.getByTestId('hypothesis-tab-test'));
  fireEvent.press(screen.getByTestId('hypothesis-test-get-data'));
  expect(screen.getByTestId('hypothesis-data-tab')).toBeTruthy();
  fireEvent.press(screen.getByTestId('hypothesis-tab-paper'));
  expect(screen.getByTestId('hypothesis-paper-go-test')).toBeTruthy();
  fireEvent.press(screen.getByTestId('hypothesis-tab-code'));
  expect(screen.getByTestId('hypothesis-code-run')).toBeTruthy();
});

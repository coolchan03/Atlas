/** Web search settings: keyed providers stay off until a key is entered and show real get-key links. */
import React from 'react';
import { Linking } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';

jest.mock('../../../src/components/AgentReachCard', () => ({ AgentReachCard: () => null }));
jest.mock('../../../src/windowsHost/LocalSearxngPanel', () => ({ LocalSearxngPanel: () => null }));

import { WebSearchSettings } from '../../../src/components/WebSearchSettings';
import { useSearchSettings } from '../../../src/services/tools/webSearchProviders';

let openURL: jest.SpyInstance;

beforeEach(() => {
  openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  useSearchSettings.setState({ provider: 'meta', keys: {}, searxngUrl: '', results: 5 });
});

afterEach(() => { openURL.mockRestore(); });

it('will not select a keyed provider before a key exists, opens the key page, and selects it after the key is entered', () => {
  const screen = render(<WebSearchSettings />);
  fireEvent.press(screen.getByTestId('web-provider-exa'));
  expect(useSearchSettings.getState().provider).toBe('meta');
  expect(screen.getByTestId('web-key-panel-exa')).toBeTruthy();
  expect(screen.getByTestId('web-search-test-note').props.children).toMatch(/needs an API key first/i);

  fireEvent.press(screen.getByTestId('web-key-link-exa'));
  expect(openURL).toHaveBeenCalledWith('https://dashboard.exa.ai');
  expect(screen.queryByTestId('web-key-use-exa')).toBeNull();

  fireEvent.changeText(screen.getByTestId('web-key-input-exa'), 'exa-key');
  fireEvent.press(screen.getByTestId('web-key-use-exa'));
  expect(useSearchSettings.getState().provider).toBe('exa');
});

it('gives each keyed search provider and x_search a get-key link', () => {
  const screen = render(<WebSearchSettings />);
  for (const [id, url] of [
    ['exa', 'https://dashboard.exa.ai'], ['parallel', 'https://platform.parallel.ai'], ['tavily', 'https://app.tavily.com'],
  ] as const) {
    fireEvent.press(screen.getByTestId(`web-provider-${id}`));
    openURL.mockClear();
    fireEvent.press(screen.getByTestId(`web-key-link-${id}`));
    expect(openURL).toHaveBeenCalledWith(url);
  }
  openURL.mockClear();
  fireEvent.press(screen.getByTestId('x-search-get-key'));
  expect(openURL).toHaveBeenCalledWith('https://console.x.ai');
});

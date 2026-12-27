/** The GitHub screen shows a clickable link to create a token before the person pastes one. */
import React from 'react';
import { Linking } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';

jest.mock('../../../src/components/ScreenHeader', () => ({ ScreenHeader: () => null }));
jest.mock('../../../src/howto/HowToSection', () => ({ HowToSection: () => null }));

import { GitHubScreen } from '../../../src/screens/GitHubScreen';

let openURL: jest.SpyInstance;

beforeEach(() => { openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true); });
afterEach(() => { openURL.mockRestore(); });

it('opens the GitHub token page from the token section', () => {
  const screen = render(<GitHubScreen />);
  expect(screen.getByText(/Create a fine-grained token on GitHub/)).toBeTruthy();
  fireEvent.press(screen.getByTestId('github-get-token'));
  expect(openURL).toHaveBeenCalledWith('https://github.com/settings/tokens');
});

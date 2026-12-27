/**
 * Atlantis About screen keeps project identity + a single source-code link.
 */
import React from 'react';
import { Linking } from 'react-native';
import { render, fireEvent } from '@testing-library/react-native';

jest.mock('../../../src/hooks/useFocusTrigger', () => ({ useFocusTrigger: () => 0 }));
jest.mock('../../../src/components/AnimatedListItem', () => ({
  AnimatedListItem: ({ children, onPress, style, testID }: any) => {
    const { TouchableOpacity } = require('react-native');
    return <TouchableOpacity style={style} onPress={onPress} testID={testID}>{children}</TouchableOpacity>;
  },
}));
jest.mock('../../../package.json', () => ({ version: '1.0.0', dependencies: { 'llama.rn': 'test' } }), { virtual: true });
jest.mock('llama.rn', () => ({
  BuildInfo: { number: 'test' },
  getBackendDevicesInfo: jest.fn().mockResolvedValue([]),
}));

import { AboutScreen } from '../../../src/screens/AboutScreen';

describe('AboutScreen — Atlantis identity', () => {
  afterEach(() => jest.restoreAllMocks());

  it('renders Atlantis identity and the open-source row', () => {
    const { getByText } = render(<AboutScreen />);
    expect(getByText('Atlantis')).toBeTruthy();
    expect(getByText('Open Source')).toBeTruthy();
    expect(getByText('View the source on GitHub')).toBeTruthy();
  });

  it('opens the Atlas source repository when Open Source is tapped', () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined as never);
    const { getByText } = render(<AboutScreen />);
    fireEvent.press(getByText('Open Source'));
    expect(openURL).toHaveBeenCalledWith('https://github.com/coolchan03/Atlas');
  });

  it('says plainly when the build is an unstamped development placeholder', () => {
    const { getByTestId, getByText } = render(<AboutScreen />);
    expect(getByTestId('about-build-stamp')).toBeTruthy();
    expect(getByText(/This is a development or placeholder build/)).toBeTruthy();
    expect(getByText(/Source commit: not recorded in this build/)).toBeTruthy();
  });
});

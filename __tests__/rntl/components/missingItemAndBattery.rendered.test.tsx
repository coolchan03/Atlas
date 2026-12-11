/** A deleted item gives a header, a reason and a way back; a fake battery reading shows nothing. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { realBatteryTemp } from '../../../src/utils/batteryTemp';
import { fmtBytes } from '../../../src/atlasTools/storage';

const mockGoBack = jest.fn();
const mockNavigate = jest.fn();
let mockCanGoBack = true;
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: mockGoBack, navigate: mockNavigate, canGoBack: () => mockCanGoBack }),
}));

import { MissingItemScreen } from '../../../src/components/MissingItemScreen';

describe('missing item screen', () => {
  beforeEach(() => { mockGoBack.mockClear(); mockNavigate.mockClear(); });

  it('shows the title, the reason and goes back', () => {
    mockCanGoBack = true;
    const { getByText } = render(<MissingItemScreen title="Team" icon="users" heading="This team was deleted" body="Open Teams." />);
    expect(getByText('Team')).toBeTruthy();
    expect(getByText('This team was deleted')).toBeTruthy();
    fireEvent.press(getByText('Go back'));
    expect(mockGoBack).toHaveBeenCalled();
  });

  it('goes home when there is nothing to go back to', () => {
    mockCanGoBack = false;
    const { getByText } = render(<MissingItemScreen title="Team" icon="users" heading="Gone" body="x" />);
    fireEvent.press(getByText('Go back'));
    expect(mockNavigate).toHaveBeenCalledWith('Main');
  });
});

describe('sensor and size text', () => {
  it('drops the -999 battery sentinel', () => {
    expect(realBatteryTemp(-999)).toBeNull();
    expect(realBatteryTemp(NaN)).toBeNull();
    expect(realBatteryTemp(31.5)).toBe(31.5);
  });
  it('never prints NaN sizes', () => {
    expect(fmtBytes(NaN)).toBe('unknown');
    expect(fmtBytes(2.5e9)).toBe('2.5 GB');
  });
});

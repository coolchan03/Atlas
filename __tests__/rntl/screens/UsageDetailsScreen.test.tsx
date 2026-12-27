/** S2-03: Settings > Advanced > Show AI usage details is one switch, off by default. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { UsageDetailsScreen } from '../../../src/settings/UsageDetailsScreen';
import { useAppStore } from '../../../src/stores/appStore';

beforeEach(() => {
  useAppStore.getState().updateSettings({ showGenerationDetails: false });
});

describe('AI usage details setting', () => {
  it('starts off and turns on with the on choice', () => {
    const view = render(<UsageDetailsScreen />);
    expect(view.getByTestId('usage-details-screen')).toBeTruthy();
    expect(useAppStore.getState().settings.showGenerationDetails).toBe(false);
    expect(view.getByText(/stays off unless you turn it on/i)).toBeTruthy();
    fireEvent.press(view.getByTestId('show-gen-details-on-button'));
    expect(useAppStore.getState().settings.showGenerationDetails).toBe(true);
    fireEvent.press(view.getByTestId('show-gen-details-off-button'));
    expect(useAppStore.getState().settings.showGenerationDetails).toBe(false);
  });

  it('hides its own heading when embedded and lists what the switch shows', () => {
    const view = render(<UsageDetailsScreen embedded />);
    expect(view.queryByText('AI usage details')).toBeNull();
    expect(view.getByText(/Token counts and context use/)).toBeTruthy();
    expect(view.getByText(/never leave this device/)).toBeTruthy();
  });
});

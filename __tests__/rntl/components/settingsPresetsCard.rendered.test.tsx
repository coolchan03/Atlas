/** Settings presets card: custom shows for a hand-made mix, and presets change only their fields (audit H28). */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { SettingsPresetsCard } from '../../../src/components/SettingsPresetsCard';
import { useAppStore } from '../../../src/stores/appStore';
import { presetById, presetValuesOf } from '../../../src/settings/presets';

describe('SettingsPresetsCard', () => {
  const before = presetValuesOf(useAppStore.getState().settings);

  afterEach(() => {
    useAppStore.getState().updateSettings(before as any);
  });

  it('shows custom for a manual mix, then applies the advanced and simple presets', () => {
    useAppStore.getState().updateSettings({ showGenerationDetails: false, thinkingEnabled: true, workThroughSteps: false, trimTools: true, safeMode: false });
    const { getByTestId, queryByTestId } = render(<SettingsPresetsCard />);
    expect(getByTestId('settings-preset-custom')).toBeTruthy();

    fireEvent.press(getByTestId('settings-preset-advanced'));
    const settings = useAppStore.getState().settings;
    expect(settings.showGenerationDetails).toBe(true);
    expect(settings.thinkingEnabled).toBe(true);
    expect(settings.workThroughSteps).toBe(true);
    expect(settings.trimTools).toBe(false);
    expect(getByTestId('settings-preset-advanced').props.accessibilityState).toMatchObject({ selected: true });
    expect(queryByTestId('settings-preset-custom')).toBeNull();

    fireEvent.press(getByTestId('settings-preset-simple'));
    expect(useAppStore.getState().settings.safeMode).toBe(false);
    expect(useAppStore.getState().settings).toMatchObject(presetById('simple').patch);
    expect(presetById('simple').patch).not.toHaveProperty('safeMode');
  });
});

/** Audit F28: the onboarding checklist sheet scrolls so its last step stays reachable on short screens. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

jest.mock('../../../src/components/AppSheet', () => {
  const ReactLib = require('react');
  const { View } = require('react-native');
  return { AppSheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => (visible ? ReactLib.createElement(View, null, children) : null) };
});

jest.mock('../../../src/components/checklist', () => {
  const ReactLib = require('react');
  const { View } = require('react-native');
  const steps = [
    { id: 'one', title: 'Download a model', subtitle: 'First step', completed: true },
    { id: 'two', title: 'Load a model', subtitle: 'Second step', completed: false },
    { id: 'last', title: 'Explore settings', subtitle: 'Last step', completed: false },
  ];
  const colors = { text: '#111111', textMuted: '#555555', textSecondary: '#444444', border: '#dddddd', primary: '#0a7a7a' };
  return {
    ProgressBar: () => ReactLib.createElement(View, { testID: 'progress' }),
    useOnboardingSteps: () => ({ steps, completedCount: 1, totalCount: steps.length }),
    useChecklistTheme: () => ({
      progressTrackColor: colors.border, progressFillColor: colors.primary, progressHeight: 4, progressBorderRadius: 2,
      progressTextColor: colors.textSecondary, progressTextFontSize: 11, itemSpacing: 2, itemTitleColor: colors.text,
      itemTitleCompletedColor: colors.textMuted, itemTitleFontSize: 13, itemSubtitleColor: colors.textSecondary,
      itemSubtitleFontSize: 12, itemPressedOpacity: 0.6, checkboxSize: 18, checkboxBorderColor: colors.border,
      checkboxBorderWidth: 1.5, checkboxBorderRadius: 9, checkboxCompletedBackground: colors.primary,
      checkboxCompletedBorderColor: colors.primary, checkmarkColor: '#ffffff', strikethroughColor: colors.textMuted,
      strikethroughHeight: 1.5, springDamping: 24, springStiffness: 140,
    }),
  };
});

jest.mock('../../../src/components/checklist/animations', () => ({
  useCheckmark: () => ({ fillProgress: { interpolate: () => '#000000' }, checkScale: { interpolate: () => 1 } }),
  useStaggeredEntrance: (count: number) => Array.from({ length: count }, () => ({ interpolate: () => 0 })),
}));

jest.mock('../../../src/theme', () => {
  const colors = { text: '#111111', textMuted: '#555555', textSecondary: '#444444', border: '#dddddd', primary: '#0a7a7a' };
  return { useTheme: () => ({ colors }) };
});

import { OnboardingSheet } from '../../../src/components/onboarding/OnboardingSheet';

describe('OnboardingSheet scroll and touch targets', () => {
  it('renders every step inside a scroll view and opens the last step', () => {
    const onStepPress = jest.fn();
    const view = render(<OnboardingSheet visible onClose={jest.fn()} onStepPress={onStepPress} />);
    expect(view.getByTestId('onboarding-sheet-scroll')).toBeTruthy();
    expect(view.getByText('Download a model')).toBeTruthy();
    expect(view.getByText('Load a model')).toBeTruthy();
    fireEvent.press(view.getByTestId('onboarding-step-last'));
    expect(onStepPress).toHaveBeenCalledWith('last');
  });
});

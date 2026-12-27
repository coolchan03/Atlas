/**
 * S2-03 persistent dismissals: a noncritical warning stays hidden after a restart until its issue changes, while
 * errors and data-loss warnings show again the next time they happen.
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('react-native-vector-icons/Feather', () => 'Icon');
jest.mock('../../../src/components/AnimatedPressable', () => {
  const { TouchableOpacity } = require('react-native');
  return { AnimatedPressable: ({ children, onPress, testID }: any) => (
    <TouchableOpacity testID={testID} onPress={onPress}>{children}</TouchableOpacity>
  ) };
});

import { ModelFailureCard } from '../../../src/components/ModelFailureCard';
import { ImageGenAdviceCard } from '../../../src/components/ImageGenAdviceCard';
import {
  CARD_DISMISSALS_STORAGE_KEY, resetCardDismissalsForTests,
} from '../../../src/components/cardDismissals';
import { useModelFailureStore, type ModelFailure } from '../../../src/stores/modelFailureStore';
import { useAppStore } from '../../../src/stores';

const warning = (message: string): ModelFailure => ({
  id: 'image', modelType: 'image', severity: 'warning', title: 'Image model notice', message,
});
const report = (failure: ModelFailure) => useModelFailureStore.getState().report(failure);

const setupImage = (steps: number, width: number) => {
  useAppStore.setState({
    downloadedImageModels: [{ id: 'img', name: 'M', modelPath: '/m', backend: 'mnn', downloadedAt: '', size: 1 }] as any,
    activeImageModelId: 'img',
    settings: { ...useAppStore.getState().settings, imageSteps: steps, imageWidth: width, imageHeight: width } as any,
  });
};

describe('S2-03 persistent card dismissals', () => {
  beforeEach(async () => {
    await resetCardDismissalsForTests();
    useModelFailureStore.getState().clear();
  });

  it('hides a dismissed warning after a restart, then shows it again when the message changes', async () => {
    report(warning('Prompt enhancement was skipped.'));
    const first = render(<ModelFailureCard />);
    expect(first.getByTestId('model-failure-image')).toBeTruthy();
    fireEvent.press(first.getByTestId('model-failure-dismiss-image'));
    expect(first.queryByTestId('model-failure-image')).toBeNull();
    await waitFor(() => {
      expect(AsyncStorage.setItem).toHaveBeenCalledWith(
        CARD_DISMISSALS_STORAGE_KEY,
        expect.stringContaining('image|warning|Image model notice|Prompt enhancement was skipped.'),
      );
    });

    // A fresh launch reads the saved dismissal back from storage.
    first.unmount();
    await resetCardDismissalsForTests({ keepStorage: true });
    report(warning('Prompt enhancement was skipped.'));
    const restarted = render(<ModelFailureCard />);
    await waitFor(() => { expect(restarted.queryByTestId('model-failure-image')).toBeNull(); });

    // The underlying issue changed (new message): the card is useful again.
    report(warning('Image model fell back to CPU.'));
    restarted.rerender(<ModelFailureCard />);
    await waitFor(() => { expect(restarted.getByTestId('model-failure-image')).toBeTruthy(); });
    restarted.unmount();
  });

  it('never keeps a data-loss warning or an error hidden across a restart', async () => {
    for (const failure of [
      warning('The chat was not saved and may be lost.'),
      { ...warning('The model could not load.'), severity: 'error' as const },
    ]) {
      await resetCardDismissalsForTests();
      useModelFailureStore.getState().clear();
      report(failure);
      const first = render(<ModelFailureCard />);
      fireEvent.press(first.getByTestId('model-failure-dismiss-image'));
      expect(first.queryByTestId('model-failure-image')).toBeNull();
      first.unmount();

      await resetCardDismissalsForTests({ keepStorage: true });
      useModelFailureStore.getState().clear();
      report(failure);
      const restarted = render(<ModelFailureCard />);
      await waitFor(() => { expect(restarted.getByTestId('model-failure-image')).toBeTruthy(); });
      restarted.unmount();
    }
  });

  it('keeps a dismissed image tip hidden for the same settings and shows it when the settings change', async () => {
    setupImage(8, 256);
    const first = render(<ImageGenAdviceCard />);
    expect(first.getByTestId('image-gen-advice-steps')).toBeTruthy();
    fireEvent.press(first.getByTestId('image-gen-advice-dismiss'));
    expect(first.queryByTestId('image-gen-advice')).toBeNull();
    await waitFor(() => {
      expect(AsyncStorage.setItem).toHaveBeenCalledWith(CARD_DISMISSALS_STORAGE_KEY, expect.stringContaining('image-gen-advice'));
    });
    first.unmount();

    await resetCardDismissalsForTests({ keepStorage: true });
    setupImage(8, 256);
    const restarted = render(<ImageGenAdviceCard />);
    await waitFor(() => { expect(restarted.queryByTestId('image-gen-advice')).toBeNull(); });

    // A different problem is a different issue and must be shown.
    setupImage(8, 512);
    restarted.rerender(<ImageGenAdviceCard />);
    await waitFor(() => { expect(restarted.getByTestId('image-gen-advice-size')).toBeTruthy(); });
    restarted.unmount();
  });
});

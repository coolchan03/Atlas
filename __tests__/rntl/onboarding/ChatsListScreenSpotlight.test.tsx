/**
 * ChatsListScreen Spotlight Integration Tests
 *
 * Renders the actual ChatsListScreen and verifies:
 * - Reactive spotlight for imageNewChat (step 14) fires when image model is loaded
 * - Spotlight does NOT fire when already shown or triedImageGen completed
 * - AttachStep indices 2 and 14 wrap the New chat button
 */

import React from 'react';
import { render, act } from '@testing-library/react-native';
import { NavigationContainer } from '@react-navigation/native';
import { useAppStore } from '../../../src/stores/appStore';
import { useChatStore } from '../../../src/stores/chatStore';
import { resetStores } from '../../utils/testHelpers';
import { createConversation, createDownloadedModel } from '../../utils/factories';
import { mockGoTo, clearSpotlightMocks } from '../../utils/spotlightMocks';

// AttachStep carries the step indices on a testable View, so the tour anchor can be checked in each list state.
jest.mock('react-native-spotlight-tour', () => {
  const base = require('../../utils/spotlightMocks').createSpotlightTourMock();
  const ReactMock = require('react');
  const { View } = require('react-native');
  return {
    ...base,
    AttachStep: ({ children, index }: any) => ReactMock.createElement(
      View,
      { testID: `spotlight-attach-${Array.isArray(index) ? index.join('-') : index}` },
      children,
    ),
  };
});

jest.mock('@react-navigation/native', () =>
  require('../../utils/spotlightMocks').createNavigationMock()
);

jest.mock('../../../src/components/AnimatedEntry', () =>
  require('../../utils/spotlightMocks').createAnimatedEntryMock()
);

jest.mock('../../../src/components/AnimatedListItem', () =>
  require('../../utils/spotlightMocks').createAnimatedListItemMock()
);

jest.mock('../../../src/components/CustomAlert', () =>
  require('../../utils/spotlightMocks').createCustomAlertMock()
);

jest.mock('../../../src/services/localDreamGenerator', () => ({
  onnxImageGeneratorService: {
    deleteGeneratedImage: jest.fn(() => Promise.resolve()),
  },
}));

jest.mock('../../../src/hooks/useFocusTrigger', () => ({
  useFocusTrigger: () => 0,
}));

jest.mock('react-native-gesture-handler/Swipeable', () => {
  const ReactMock = require('react');
  return ReactMock.forwardRef(({ children }: any, _ref: any) => children);
});

import { ChatsListScreen } from '../../../src/screens/ChatsListScreen';

let unmountFn: (() => void) | null = null;

function renderScreen() {
  const result = render(
    <NavigationContainer>
      <ChatsListScreen />
    </NavigationContainer>
  );
  unmountFn = result.unmount;
  return result;
}

describe('ChatsListScreen Spotlight Integration', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    resetStores();
    clearSpotlightMocks();
    unmountFn = null;
  });

  afterEach(() => {
    if (unmountFn) { unmountFn(); unmountFn = null; }
    jest.useRealTimers();
  });

  // ========================================================================
  // Reactive: Image New Chat spotlight (step 14)
  // ========================================================================
  describe('reactive: imageNewChat spotlight (step 14)', () => {
    it('fires goTo(14) when image model is loaded', () => {
      act(() => {
        useAppStore.getState().setActiveImageModelId('img-model');
      });

      renderScreen();

      act(() => { jest.advanceTimersByTime(800); });
      expect(mockGoTo).toHaveBeenCalledWith(14);
      expect(useAppStore.getState().shownSpotlights.imageNewChat).toBe(true);
    });

    it('does NOT fire when no image model is loaded', () => {
      renderScreen();

      act(() => { jest.advanceTimersByTime(1000); });
      expect(mockGoTo).not.toHaveBeenCalled();
    });

    it('does NOT fire when already shown', () => {
      act(() => {
        useAppStore.getState().setActiveImageModelId('img-model');
        useAppStore.getState().markSpotlightShown('imageNewChat');
      });

      renderScreen();

      act(() => { jest.advanceTimersByTime(1000); });
      expect(mockGoTo).not.toHaveBeenCalled();
    });

    it('does NOT fire when triedImageGen is completed', () => {
      act(() => {
        useAppStore.getState().setActiveImageModelId('img-model');
        useAppStore.getState().completeChecklistStep('triedImageGen');
      });

      renderScreen();

      act(() => { jest.advanceTimersByTime(1000); });
      expect(mockGoTo).not.toHaveBeenCalled();
    });

    it('fires when image model is loaded AFTER mount', () => {
      renderScreen();

      act(() => { jest.advanceTimersByTime(1000); });
      expect(mockGoTo).not.toHaveBeenCalled();

      act(() => {
        useAppStore.getState().setActiveImageModelId('img-model');
      });

      act(() => { jest.advanceTimersByTime(800); });
      expect(mockGoTo).toHaveBeenCalledWith(14);
    });
  });

  // ========================================================================
  // The New chat button renders (verifies component mounts correctly)
  // ========================================================================
  describe('New chat button', () => {
    it('anchors steps 2 and 14 on the inline action when the list is empty', () => {
      act(() => {
        useAppStore.getState().addDownloadedModel(createDownloadedModel());
      });

      const { getByTestId, queryByTestId } = renderScreen();
      expect(getByTestId('empty-new-chat')).toBeTruthy();
      expect(queryByTestId('new-chat-fab')).toBeNull();
      expect(getByTestId('chats-new-chat-header')).toBeTruthy();
      expect(getByTestId('spotlight-attach-2-14').findByProps({ testID: 'empty-new-chat' })).toBeTruthy();
    });

    it('anchors steps 2 and 14 on the floating action when the list has chats', () => {
      act(() => {
        useAppStore.getState().addDownloadedModel(createDownloadedModel());
        useChatStore.setState({ conversations: [createConversation({ title: 'Existing chat' })] });
      });

      const { getByTestId, queryByTestId } = renderScreen();
      expect(getByTestId('new-chat-fab')).toBeTruthy();
      expect(queryByTestId('empty-new-chat')).toBeNull();
      expect(getByTestId('chats-new-chat-header')).toBeTruthy();
      expect(getByTestId('spotlight-attach-2-14').findByProps({ testID: 'new-chat-fab' })).toBeTruthy();
    });
  });
});

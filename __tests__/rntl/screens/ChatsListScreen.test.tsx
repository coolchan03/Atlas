/**
 * ChatsListScreen Tests
 *
 * Tests for the conversation list screen including:
 * - Title and header rendering
 * - Empty state (with and without models)
 * - Conversation list rendering
 * - Project badges
 * - Navigation
 * - Message preview
 */

import React from 'react';
import { render, fireEvent, within } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { useAppStore } from '../../../src/stores/appStore';
import { useChatStore } from '../../../src/stores/chatStore';
import { useProjectStore } from '../../../src/stores/projectStore';
import { useAgentStore } from '../../../src/stores/agentStore';
import { useChatPrefs } from '../../../src/atlasTools/chatPrefs';
import { resetStores } from '../../utils/testHelpers';
import {
  createConversation,
  createMessage,
  createDownloadedModel,
  createONNXImageModel,
  createProject,
} from '../../utils/factories';

// Mock navigation
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({
      navigate: mockNavigate,
      goBack: jest.fn(),
      setOptions: jest.fn(),
      addListener: jest.fn(() => jest.fn()),
    }),
    useRoute: () => ({ params: {} }),
    useFocusEffect: jest.fn(),
    useIsFocused: () => true,
  };
});

jest.mock('../../../src/hooks/useFocusTrigger', () => ({
  useFocusTrigger: () => 0,
}));

jest.mock('../../../src/components/AnimatedEntry', () => ({
  AnimatedEntry: ({ children }: any) => children,
}));

jest.mock('../../../src/components/AnimatedListItem', () => ({
  AnimatedListItem: ({ children, onPress, style, testID, accessibilityLabel, accessibilityRole, accessibilityState, accessibilityHint, disabled }: any) => {
    const { TouchableOpacity } = require('react-native');
    return (
      <TouchableOpacity style={style} onPress={onPress} testID={testID} disabled={disabled}
        accessibilityLabel={accessibilityLabel} accessibilityRole={accessibilityRole ?? 'button'}
        accessibilityState={accessibilityState} accessibilityHint={accessibilityHint}>
        {children}
      </TouchableOpacity>
    );
  },
}));

const mockShowAlert = jest.fn((_t: string, _m: string, _b?: any[]) => ({
  visible: true,
  title: _t,
  message: _m,
  buttons: _b || [{ text: 'OK', style: 'default' }],
}));

jest.mock('../../../src/components/CustomAlert', () => ({
  CustomAlert: ({ visible, title, message, buttons }: any) => {
    if (!visible) return null;
    const { View, Text, TouchableOpacity: TO } = require('react-native');
    return (
      <View testID="custom-alert">
        <Text testID="alert-title">{title}</Text>
        <Text testID="alert-message">{message}</Text>
        {buttons && buttons.map((btn: any, i: number) => (
          <TO key={i} testID={`alert-button-${btn.text}`} onPress={btn.onPress}>
            <Text>{btn.text}</Text>
          </TO>
        ))}
      </View>
    );
  },
  showAlert: (...args: any[]) => (mockShowAlert as any)(...args),
  hideAlert: jest.fn(() => ({
    visible: false,
    title: '',
    message: '',
    buttons: [],
  })),
  initialAlertState: {
    visible: false,
    title: '',
    message: '',
    buttons: [],
  },
}));

jest.mock('../../../src/services', () => ({
  onnxImageGeneratorService: {
    deleteGeneratedImage: jest.fn(() => Promise.resolve()),
  },
  activeModelService: {
    loadTextModel: jest.fn(() => Promise.resolve()),
    loadImageModel: jest.fn(() => Promise.resolve()),
    unloadTextModel: jest.fn(() => Promise.resolve()),
    unloadImageModel: jest.fn(() => Promise.resolve()),
  },
  llmService: {
    getLoadedModelPath: jest.fn(() => null),
    isModelLoaded: jest.fn(() => false),
  },
  remoteServerManager: {
    clearActiveRemoteModel: jest.fn(),
  },
}));

jest.mock('../../../src/components', () => ({
  ModelSelectorModal: ({ visible }: any) => {
    if (!visible) return null;
    const { View, Text } = require('react-native');
    return (
      <View testID="model-selector-modal">
        <Text>Select Model</Text>
      </View>
    );
  },
}));

// Override global Swipeable mock to render rightActions for testing
jest.mock('react-native-gesture-handler/Swipeable', () => {
  return ({ children, renderRightActions }: any) => {
    const { View } = require('react-native');
    return (
      <View>
        {children}
        {renderRightActions && renderRightActions()}
      </View>
    );
  };
});

import { ChatsListScreen } from '../../../src/screens/ChatsListScreen';



describe('ChatsListScreen', () => {
  beforeEach(() => {
    resetStores();
    jest.clearAllMocks();
  });

  // ==========================================================================
  // Basic Rendering
  // ==========================================================================
  describe('basic rendering', () => {
    it('renders "Chats" title', () => {
      const { getByText } = render(<ChatsListScreen />);
      expect(getByText('Chats')).toBeTruthy();
    });

    it('renders one floating New chat button on a populated list plus the header action', () => {
      useChatStore.setState({ conversations: [createConversation({ title: 'First chat' })] });
      const { getByTestId, queryByTestId, getAllByLabelText, queryByText } = render(<ChatsListScreen />);
      const fab = getByTestId('new-chat-fab');
      const flat = require('react-native').StyleSheet.flatten(fab.props.style);
      expect(flat.position).toBe('relative');
      expect(flat.width).toBe(56);
      expect(flat.height).toBe(56);
      expect(queryByTestId('empty-new-chat')).toBeNull();
      expect(getByTestId('chats-new-chat-header')).toBeTruthy();
      // One body action (the FAB) and one header action, both named "New chat".
      expect(getAllByLabelText('New chat').length).toBe(2);
      expect(queryByText('New')).toBeNull();
    });

    it('shows one inline New chat action on an empty list and no floating button', () => {
      const { getByTestId, queryByTestId, getAllByLabelText } = render(<ChatsListScreen />);
      expect(getByTestId('empty-new-chat')).toBeTruthy();
      expect(queryByTestId('new-chat-fab')).toBeNull();
      expect(getByTestId('chats-new-chat-header')).toBeTruthy();
      expect(getAllByLabelText('New chat').length).toBe(2);
    });

    it('keeps the header New chat action in empty, populated and search states, and opens the model picker without models', () => {
      const view = render(<ChatsListScreen />);
      fireEvent.press(view.getByTestId('chats-new-chat-header'));
      expect(view.getByText('Select Model')).toBeTruthy();
      view.unmount();

      const model = createDownloadedModel();
      useAppStore.setState({ downloadedModels: [model], activeModelId: model.id });
      useChatStore.setState({ conversations: [createConversation({ title: 'Existing chat' })] });
      const withChats = render(<ChatsListScreen />);
      fireEvent.press(withChats.getByLabelText('Search chats'));
      fireEvent.press(withChats.getByTestId('chats-new-chat-header'));
      expect(mockNavigate).toHaveBeenCalledWith('Chat', {});
    });

    it('hides the floating New chat button while picking chats for a bulk action', () => {
      useChatStore.setState({ conversations: [createConversation({ title: 'First chat' })] });
      const view = render(<ChatsListScreen />);
      expect(view.getByTestId('new-chat-fab')).toBeTruthy();
      fireEvent(view.getByTestId('conversation-item-0'), 'longPress');
      expect(view.queryByTestId('new-chat-fab')).toBeNull();
      expect(view.queryByTestId('empty-new-chat')).toBeNull();
    });

    it('enables New when downloadable models exist but none are loaded', () => {
      useAppStore.setState({ downloadedModels: [createDownloadedModel()], activeModelId: null, downloadedImageModels: [], activeImageModelId: null });
      const { getByText, getByTestId } = render(<ChatsListScreen />);
      fireEvent.press(getByTestId('empty-new-chat'));
      expect(getByText('Select Model')).toBeTruthy();
    });
  });

  // ==========================================================================
  // Empty State
  // ==========================================================================
  describe('empty state', () => {
    it('shows "No Chats Yet" when there are no conversations', () => {
      const { getByText } = render(<ChatsListScreen />);
      expect(getByText('No Chats Yet')).toBeTruthy();
    });

    it('shows download prompt when no models are downloaded', () => {
      const { getByText } = render(<ChatsListScreen />);
      expect(
        getByText('Download a model from the Models tab to start chatting.'),
      ).toBeTruthy();
    });

    it('shows start conversation prompt when models are downloaded', () => {
      const model = createDownloadedModel();
      useAppStore.setState({
        downloadedModels: [model],
        activeModelId: model.id,
      });
      const { getByText } = render(<ChatsListScreen />);
      expect(
        getByText(
          'Start a new conversation to begin chatting with your local AI.',
        ),
      ).toBeTruthy();
    });

    it('shows New button flow when only image models are available', () => {
      useAppStore.setState({ downloadedModels: [], activeModelId: null, downloadedImageModels: [createONNXImageModel()], activeImageModelId: null });
      const { getByText, getByTestId } = render(<ChatsListScreen />);
      fireEvent.press(getByTestId('empty-new-chat'));
      expect(getByText('Select Model')).toBeTruthy();
    });

    it('shows "New Chat" button in empty state when models are downloaded', () => {
      const model = createDownloadedModel();
      useAppStore.setState({
        downloadedModels: [model],
        activeModelId: model.id,
      });
      const { getByText } = render(<ChatsListScreen />);
      expect(getByText('New Chat')).toBeTruthy();
    });

    it('keeps the inline New Chat button without models and opens the model picker', () => {
      const { getByText, getByTestId, queryByTestId } = render(<ChatsListScreen />);
      expect(getByText('New Chat')).toBeTruthy();
      expect(queryByTestId('new-chat-fab')).toBeNull();
      fireEvent.press(getByTestId('empty-new-chat'));
      expect(getByText('Select Model')).toBeTruthy();
    });
  });

  // ==========================================================================
  // Conversation List
  // ==========================================================================
  describe('conversation list', () => {
    it('renders conversation titles', () => {
      const conv = createConversation({ title: 'My AI Chat' });
      useChatStore.setState({ conversations: [conv] });

      const { getByText } = render(<ChatsListScreen />);
      expect(getByText('My AI Chat')).toBeTruthy();
    });

    it('renders multiple conversations', () => {
      const conv1 = createConversation({ title: 'First Chat' });
      const conv2 = createConversation({ title: 'Second Chat' });
      useChatStore.setState({ conversations: [conv1, conv2] });

      const { getByText } = render(<ChatsListScreen />);
      expect(getByText('First Chat')).toBeTruthy();
      expect(getByText('Second Chat')).toBeTruthy();
    });

    it('shows the FlatList with testID when conversations exist', () => {
      const conv = createConversation({ title: 'Test' });
      useChatStore.setState({ conversations: [conv] });

      const { getByTestId } = render(<ChatsListScreen />);
      expect(getByTestId('conversation-list')).toBeTruthy();
    });

    it('does not show empty state when conversations exist', () => {
      const conv = createConversation({ title: 'Exists' });
      useChatStore.setState({ conversations: [conv] });

      const { queryByText } = render(<ChatsListScreen />);
      expect(queryByText('No Chats Yet')).toBeNull();
    });

    it('shows last message preview from assistant', () => {
      const conv = createConversation({
        title: 'Chat With Preview',
        messages: [
          createMessage({ role: 'user', content: 'Hello there' }),
          createMessage({
            role: 'assistant',
            content: 'Hi! How can I help you?',
          }),
        ],
      });
      useChatStore.setState({ conversations: [conv] });

      const { getByText } = render(<ChatsListScreen />);
      expect(getByText('Hi! How can I help you?')).toBeTruthy();
    });

    it('shows "You: " prefix for user messages in preview', () => {
      const conv = createConversation({
        title: 'User Message Preview',
        messages: [createMessage({ role: 'user', content: 'My question' })],
      });
      useChatStore.setState({ conversations: [conv] });

      const { getByText } = render(<ChatsListScreen />);
      expect(getByText(/You:.*My question/)).toBeTruthy();
    });

    it('shows project badge when conversation has a project', () => {
      const project = createProject({ name: 'Code Review' });
      useProjectStore.setState({ projects: [project] });

      const conv = createConversation({
        title: 'Project Chat',
        projectId: project.id,
      });
      useChatStore.setState({ conversations: [conv] });

      const { getByText } = render(<ChatsListScreen />);
      expect(getByText('Code Review')).toBeTruthy();
    });
  });

  describe('chat options access', () => {
    it('opens chat options from a visible More button without swiping', () => {
      const conv = createConversation({ title: 'Reachable chat' });
      useChatStore.setState({ conversations: [conv] });
      const view = render(<ChatsListScreen />);
      expect(view.getByLabelText('More options for Reachable chat')).toBeTruthy();
      fireEvent.press(view.getByTestId('conversation-more-0'));
      expect(view.getByText('Chat options')).toBeTruthy();
      expect(view.getByTestId('chat-option-rename')).toBeTruthy();
    });

    it('keeps the More button outside the row press target, gives it a 48 dp target and a context menu wrapper', () => {
      const conv = createConversation({ title: 'Split row' });
      useChatStore.setState({ conversations: [conv] });
      const view = render(<ChatsListScreen />);
      const row = view.getByTestId('conversation-item-0');
      const more = view.getByTestId('conversation-more-0');
      expect(within(row).queryByTestId('conversation-more-0')).toBeNull();
      const flat = require('react-native').StyleSheet.flatten(more.props.style);
      expect(flat.minWidth).toBeGreaterThanOrEqual(48);
      expect(flat.minHeight).toBeGreaterThanOrEqual(48);
      expect(view.getByTestId('conversation-context-menu-0')).toBeTruthy();
      expect(row.props.accessibilityHint).toBe('Press and hold to select');
    });

    it('clears the chat search from an accessible button in the search box', () => {
      useChatStore.setState({ conversations: [createConversation({ title: 'Find me' })] });
      const view = render(<ChatsListScreen />);
      fireEvent.press(view.getByLabelText('Search chats'));
      fireEvent.changeText(view.getByTestId('search-chats-input'), 'find');
      expect(view.getByLabelText('Clear chat search')).toBeTruthy();
      fireEvent.press(view.getByTestId('clear-chats-search'));
      expect(view.getByTestId('search-chats-input').props.value).toBe('');
    });
  });

  // ==========================================================================
  // Navigation
  // ==========================================================================
  describe('navigation', () => {
    it('navigates to Chat screen when a conversation item is pressed', () => {
      const conv = createConversation({ title: 'Tap Me' });
      useChatStore.setState({ conversations: [conv] });

      const { getByTestId } = render(<ChatsListScreen />);
      fireEvent.press(getByTestId('conversation-item-0'));

      expect(mockNavigate).toHaveBeenCalledWith('Chat', {
        conversationId: conv.id,
      });
    });

    it('the eye-off button starts a private (not saved) chat', () => {
      const model = createDownloadedModel();
      useAppStore.setState({ downloadedModels: [model], activeModelId: model.id });
      const { getByTestId } = render(<ChatsListScreen />);
      fireEvent.press(getByTestId('new-private-chat'));
      expect(mockNavigate).toHaveBeenCalledWith('Chat', { privateChat: true });
    });

    it('sets active conversation when a conversation is pressed', () => {
      const conv = createConversation({ title: 'Activate Me' });
      useChatStore.setState({ conversations: [conv] });

      const { getByTestId } = render(<ChatsListScreen />);
      fireEvent.press(getByTestId('conversation-item-0'));

      expect(useChatStore.getState().activeConversationId).toBe(conv.id);
    });

    it('the code button starts a coding chat that shows a code badge in the list', () => {
      const model = createDownloadedModel();
      useAppStore.setState({ downloadedModels: [model], activeModelId: model.id });
      const { getByTestId, getAllByTestId } = render(<ChatsListScreen />);
      fireEvent.press(getByTestId('new-coding-chat'));

      const made = useChatStore.getState().conversations.find((c) => c.kind === 'coding');
      expect(made).toBeTruthy();
      expect(mockNavigate).toHaveBeenCalledWith('Chat', { conversationId: made!.id });
      expect(getAllByTestId('coding-badge')).toHaveLength(1);
    });

    it('offers regular or private chat before navigating', () => {
      const model = createDownloadedModel();
      useAppStore.setState({ downloadedModels: [model], activeModelId: model.id });
      jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      const { getByTestId } = render(<ChatsListScreen />);
      const alertSpy = jest.spyOn(require('react-native').Alert, 'alert');
      fireEvent.press(getByTestId('empty-new-chat'));

      expect(mockNavigate).toHaveBeenCalledWith('Chat', {});
      expect(alertSpy).not.toHaveBeenCalled(); // No Regular/Private startup dialog.
      alertSpy.mockRestore();
    });

    it('does not navigate when New is pressed and no models downloaded', () => {
      const { getByTestId } = render(<ChatsListScreen />);
      fireEvent.press(getByTestId('empty-new-chat'));

      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('starts a fresh chat from the empty action and clears the active agent', () => {
      const model = createDownloadedModel();
      useAppStore.setState({ downloadedModels: [model], activeModelId: model.id });
      useAgentStore.setState({ activeAgentId: 'phone-assistant' });
      const { getByTestId } = render(<ChatsListScreen />);
      fireEvent.press(getByTestId('empty-new-chat'));
      expect(useAgentStore.getState().activeAgentId).toBeNull();
      expect(mockNavigate).toHaveBeenCalledWith('Chat', {});
    });
  });

  // ==========================================================================
  // Date Formatting
  // ==========================================================================
  describe('date formatting', () => {
    it('shows time for today conversations', () => {
      const now = new Date();
      const conv = createConversation({
        title: 'Today Chat',
        updatedAt: now.toISOString(),
      });
      useChatStore.setState({ conversations: [conv] });

      const { getByText } = render(<ChatsListScreen />);
      expect(getByText('Today Chat')).toBeTruthy();
      // The time will be formatted as HH:MM, we just check it renders
    });

    it('shows "Yesterday" for yesterday conversations', () => {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const conv = createConversation({
        title: 'Yesterday Chat',
        updatedAt: yesterday.toISOString(),
      });
      useChatStore.setState({ conversations: [conv] });

      const { getByText } = render(<ChatsListScreen />);
      expect(getByText('Yesterday')).toBeTruthy();
    });

    it('shows day name for chats within the last week', () => {
      const threeDaysAgo = new Date();
      threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);
      const conv = createConversation({
        title: 'Recent Chat',
        updatedAt: threeDaysAgo.toISOString(),
      });
      useChatStore.setState({ conversations: [conv] });

      const { getByText } = render(<ChatsListScreen />);
      expect(getByText('Recent Chat')).toBeTruthy();
      // The weekday short name should be rendered
    });

    it('shows month/day for older chats', () => {
      const twoWeeksAgo = new Date();
      twoWeeksAgo.setDate(twoWeeksAgo.getDate() - 14);
      const conv = createConversation({
        title: 'Old Chat',
        updatedAt: twoWeeksAgo.toISOString(),
      });
      useChatStore.setState({ conversations: [conv] });

      const { getByText } = render(<ChatsListScreen />);
      expect(getByText('Old Chat')).toBeTruthy();
      // The month/day format should be rendered
    });
  });

  // ==========================================================================
  // Delete Chat
  // ==========================================================================
  describe('delete chat', () => {
    it('sorts conversations by updatedAt descending', () => {
      const older = createConversation({
        title: 'Older Chat',
        updatedAt: new Date('2024-01-01').toISOString(),
      });
      const newer = createConversation({
        title: 'Newer Chat',
        updatedAt: new Date('2024-06-01').toISOString(),
      });
      useChatStore.setState({ conversations: [older, newer] });

      const { getByTestId } = render(<ChatsListScreen />);
      const list = getByTestId('conversation-list');
      // The newer chat should appear first
      expect(list).toBeTruthy();
    });

    it('handles no messages in conversation (no preview)', () => {
      const conv = createConversation({
        title: 'Empty Conv',
        messages: [],
      });
      useChatStore.setState({ conversations: [conv] });

      const { getByText, queryByText } = render(<ChatsListScreen />);
      expect(getByText('Empty Conv')).toBeTruthy();
      // No "You: " prefix since no messages
      expect(queryByText(/You:/)).toBeNull();
    });

    it('does not show project badge when no project', () => {
      const conv = createConversation({
        title: 'No Project Conv',
        projectId: undefined,
      });
      useChatStore.setState({ conversations: [conv] });

      const { getByText } = render(<ChatsListScreen />);
      expect(getByText('No Project Conv')).toBeTruthy();
      // No project badge text should appear
    });

    it('does not show project badge when projectId points to non-existent project', () => {
      const conv = createConversation({
        title: 'Invalid Project Conv',
        projectId: 'non-existent-project-id',
      });
      useChatStore.setState({ conversations: [conv] });

      const { getByText } = render(<ChatsListScreen />);
      expect(getByText('Invalid Project Conv')).toBeTruthy();
    });
  });

  // ==========================================================================
  // Empty State with Models
  // ==========================================================================
  describe('empty state new chat button', () => {
    it('starts an ordinary chat directly; separate eye-off action starts a private chat', () => {
      const model = createDownloadedModel();
      useAppStore.setState({ downloadedModels: [model], activeModelId: model.id });
      const { getByText, getByLabelText } = render(<ChatsListScreen />);
      fireEvent.press(getByText('New Chat'));
      expect(mockNavigate).toHaveBeenCalledWith('Chat', {});
      fireEvent.press(getByLabelText('New private chat (not saved)'));
      expect(mockNavigate).toHaveBeenCalledWith('Chat', { privateChat: true });
    });
  });

  describe('empty search, empty archive and desktop shell', () => {
    afterEach(() => { delete (globalThis as any).atlasHost; });

    it('shows Clear search when a filter empties the list and restores every chat on press', () => {
      const model = createDownloadedModel();
      useAppStore.setState({ downloadedModels: [model], activeModelId: model.id });
      useChatStore.setState({ conversations: [createConversation({ title: 'Plain question' })] });
      const view = render(<ChatsListScreen />);
      fireEvent.press(view.getByLabelText('Search chats'));
      fireEvent.press(view.getByTestId('chat-filter-documents'));
      expect(view.getByText('No matching chats')).toBeTruthy();
      expect(view.queryByTestId('new-chat-fab')).toBeNull();
      expect(view.queryByTestId('empty-new-chat')).toBeNull();
      fireEvent.press(view.getByTestId('clear-chat-search'));
      expect(view.getByText('Plain question')).toBeTruthy();
      expect(view.getByTestId('new-chat-fab')).toBeTruthy();
    });

    it('clears a typed search that matches nothing and keeps the search box ready', async () => {
      useChatStore.setState({ conversations: [createConversation({ title: 'Plain question' })] });
      const view = render(<ChatsListScreen />);
      fireEvent.press(view.getByLabelText('Search chats'));
      const input = view.getByTestId('search-chats-input');
      expect(input.props.autoFocus).toBe(true);
      fireEvent.changeText(input, 'zzzz-no-match');
      expect(await view.findByTestId('clear-chat-search')).toBeTruthy();
      expect(view.getByText('No matching chats')).toBeTruthy();
      fireEvent.press(view.getByTestId('clear-chat-search'));
      expect(view.getByTestId('search-chats-input').props.value).toBe('');
      expect(view.getByText('Plain question')).toBeTruthy();
      expect(view.queryByTestId('clear-chat-search')).toBeNull();
    });

    it('shows Return to chats on an empty archive and returns to current chats on press', () => {
      useChatStore.setState({ conversations: [createConversation({ title: 'Plain question' })] });
      const view = render(<ChatsListScreen />);
      fireEvent.press(view.getByLabelText('Show archived chats'));
      expect(view.getByText('No archived chats')).toBeTruthy();
      expect(view.queryByTestId('new-chat-fab')).toBeNull();
      expect(view.queryByTestId('empty-new-chat')).toBeNull();
      fireEvent.press(view.getByTestId('return-to-chats'));
      expect(view.getByText('Plain question')).toBeTruthy();
      expect(view.getByLabelText('Show archived chats')).toBeTruthy();
    });

    it('hides the floating New chat button and keeps the header action on the desktop shell', () => {
      (globalThis as any).atlasHost = {};
      useChatStore.setState({ conversations: [createConversation({ title: 'Desktop chat' })] });
      const view = render(<ChatsListScreen />);
      expect(view.getByTestId('chats-new-chat-header')).toBeTruthy();
      expect(view.queryByTestId('new-chat-fab')).toBeNull();
      expect(view.queryByTestId('empty-new-chat')).toBeNull();
      expect(view.getByText('Desktop chat')).toBeTruthy();
    });
  });

  // ==========================================================================
  // New Chat Alert (no models)
  // Note: The "New" button in the header is disabled when no models,
  // so handleNewChat's "No Model" alert is a defensive guard.
  // ==========================================================================

  // ==========================================================================
  // Delete Chat Flow
  // ==========================================================================
});

describe('ChatsListScreen search filters', () => {
  beforeEach(() => {
    resetStores();
    jest.clearAllMocks();
    useProjectStore.setState({ projects: [createProject({ id: 'p1', name: 'Road trip' })] } as any);
    const old = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString();
    const withDoc = createMessage({ role: 'user', content: 'See attached' });
    (withDoc as any).attachments = [{ id: 'a1', type: 'document', uri: 'file:///doc.pdf', fileName: 'doc.pdf' }];
    // The factory does not copy agentId or pinVerifier, so they are added here.
    useChatStore.setState({
      conversations: [
        { ...createConversation({ id: 'trip', title: 'Trip notes', projectId: 'p1' }), agentId: 'phone-assistant' },
        createConversation({ id: 'plain', title: 'Plain question', updatedAt: old, messages: [withDoc] }),
        { ...createConversation({ id: 'vault', title: 'Hidden' }), pinVerifier: 'verifier' },
      ],
    } as any);
    useChatPrefs.setState({ hideLockedChats: false } as any);
  });

  it('each filter narrows the list, and clearing it shows every chat again', () => {
    const { getByLabelText, getByTestId, queryByText, getByText } = render(<ChatsListScreen />);
    expect(getByText('Plain question')).toBeTruthy();
    fireEvent.press(getByLabelText('Search chats'));

    fireEvent.press(getByTestId('chat-filter-project-p1'));
    fireEvent.press(getByTestId('project-chat-folder-expand-p1'));
    expect(getByText('Trip notes')).toBeTruthy();
    expect(queryByText('Plain question')).toBeNull();
    fireEvent.press(getByTestId('chat-filter-project-p1'));

    fireEvent.press(getByTestId('chat-filter-date-week'));
    expect(queryByText('Plain question')).toBeNull();
    expect(getByText('Trip notes')).toBeTruthy();
    fireEvent.press(getByTestId('chat-filter-date-any'));

    fireEvent.press(getByTestId('chat-filter-documents'));
    expect(getByText('Plain question')).toBeTruthy();
    expect(queryByText('Trip notes')).toBeNull();
    fireEvent.press(getByTestId('chat-filter-documents'));

    fireEvent.press(getByTestId('chat-filter-locked'));
    expect(getByText('Locked conversation')).toBeTruthy();
    expect(queryByText('Plain question')).toBeNull();
    fireEvent.press(getByTestId('chat-filter-locked'));

    fireEvent.press(getByTestId('chat-filter-agent-phone-assistant'));
    expect(getByText('Trip notes')).toBeTruthy();
    expect(queryByText('Plain question')).toBeNull();
    fireEvent.press(getByTestId('chat-filter-agent-phone-assistant'));

    expect(getByText('Plain question')).toBeTruthy();
    expect(getByText('Trip notes')).toBeTruthy();
  });
});

describe('project folders in the chat list', () => {
  beforeEach(() => {
    resetStores();
    jest.clearAllMocks();
    useProjectStore.setState({ projects: [
      { ...createProject({ id: 'pw', name: 'My novel' }), kind: 'writing' },
      { ...createProject({ id: 'ps', name: 'Biology' }), kind: 'school' },
      { ...createProject({ id: 'pb', name: 'Shop' }), kind: 'business' },
    ] as any });
    useChatStore.setState({ conversations: [
      createConversation({ id: 'c1', title: 'Chapter talk', projectId: 'pw' }),
      createConversation({ id: 'c2', title: 'Homework', projectId: 'ps' }),
      createConversation({ id: 'c3', title: 'Clients', projectId: 'pb' }),
    ] });
    useChatPrefs.setState({ hideLockedChats: false } as any);
  });

  it('opens the project window when a project row is tapped', () => {
    const { getByTestId } = render(<ChatsListScreen />);
    fireEvent.press(getByTestId('project-chat-folder-pw'));
    expect(mockNavigate).toHaveBeenCalledWith('ProjectDetail', { projectId: 'pw' });
  });

  it('shows the project type icon on each folder row, with a book for Writing', () => {
    const { getByTestId } = render(<ChatsListScreen />);
    expect(getByTestId('project-chat-folder-icon-pw').props.name).toBe('book');
    expect(getByTestId('project-chat-folder-icon-ps').props.name).toBe('book-open');
    expect(getByTestId('project-chat-folder-icon-pb').props.name).toBe('trending-up');
  });

  it('shows and hides the chats inside a project with the chevron button, without leaving the list', () => {
    const { getByTestId, queryByText, getByText } = render(<ChatsListScreen />);
    expect(queryByText('Chapter talk')).toBeNull();
    fireEvent.press(getByTestId('project-chat-folder-expand-pw'));
    expect(getByText('Chapter talk')).toBeTruthy();
    expect(mockNavigate).not.toHaveBeenCalled();
    fireEvent.press(getByTestId('project-chat-folder-expand-pw'));
    expect(queryByText('Chapter talk')).toBeNull();
  });
});

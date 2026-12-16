/**
 * Safe mode: the app starts with no tools. The tool list shows none, and a chat's turn sends none,
 * until the person turns safe mode off again.
 */
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: undefined }),
}));

import { ToolsScreen } from '../../../src/screens/ToolsScreen';
import { useAppStore } from '../../../src/stores/appStore';
import { useChatStore } from '../../../src/stores/chatStore';
import { toolsForConversation } from '../../../src/services/tools/chatTools';

const chat = { id: 'c1', title: 'Plans', modelId: 'm', messages: [], createdAt: 'x', updatedAt: 'x', enabledTools: ['web_search'] };

beforeEach(() => {
  useAppStore.getState().updateSettings({ enabledTools: ['web_search'], safeMode: true });
  useChatStore.setState({ conversations: [chat] } as any);
});

it('shows no tools in the tool list while safe mode is on', () => {
  const screen = render(<ToolsScreen />);
  expect(screen.queryByTestId('tool-picker-row-web_search')).toBeNull();
  expect(screen.queryByTestId('tool-groups')).toBeNull();
  expect(toolsForConversation(chat)).toEqual([]);
});

it('brings the tools back when safe mode is turned off', () => {
  const screen = render(<ToolsScreen />);
  fireEvent(screen.getByTestId('safe-mode-switch'), 'valueChange', false);
  expect(useAppStore.getState().settings.safeMode).toBe(false);
  fireEvent.press(screen.getByTestId('tools-individual-toggle'));
  expect(screen.getByTestId('tool-picker-row-web_search')).toBeTruthy();
  expect(toolsForConversation(chat)).toEqual(['web_search']);
});

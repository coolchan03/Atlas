/**
 * The Windows desktop chat sidebar uses the shared chat actions for its right-click menu:
 * Open, Rename, Pin, Export as Markdown, Move to project and Delete.
 */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { DesktopSidebar } from '../../../src/navigation/DesktopSidebar';
import { ContextMenu } from '../../../src/windowsHost/ContextMenu';
import { useChatStore } from '../../../src/stores';
import { useProjectStore } from '../../../src/stores/projectStore';
import { useSchedule } from '../../../src/schedule/store';

const chat = (over: Record<string, unknown> = {}) => ({
  id: 'c1',
  title: 'Trip notes',
  messages: [{ id: 'm1', role: 'user', content: 'Plan Madrid', timestamp: 1 }],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-03-01T00:00:00Z',
  modelId: 'm',
  ...over,
});

const menuFor = (screen: ReturnType<typeof render>, id: string) => {
  const menu = screen.UNSAFE_getAllByType(ContextMenu).find((item) => item.props.testID === `desktop-chat-menu-${id}`);
  if (!menu) throw new Error(`No context menu for ${id}`);
  return menu.props.items() as Array<{ label: string; onPress: () => void }>;
};

beforeEach(() => {
  useSchedule.setState({ tasks: [] } as never);
  useProjectStore.setState({ projects: [{ id: 'p1', name: 'Holiday' }] as never });
  useChatStore.setState({ conversations: [chat()] as never });
});

afterEach(() => {
  useChatStore.setState({ conversations: [] } as never);
});

it('uses the shared chat menu items and opens the shared rename and move dialogs', async () => {
  const screen = render(<DesktopSidebar />);
  expect(screen.getByTestId('side-rail-chat-c1')).toBeTruthy();

  let items = menuFor(screen, 'c1');
  expect(items.map((item) => item.label)).toEqual([
    'Open', 'Rename', 'Pin to top', 'Export as Markdown', 'Move to project', 'Delete',
  ]);

  // Pin from the sidebar menu.
  act(() => { items.find((item) => item.label === 'Pin to top')!.onPress(); });
  expect(useChatStore.getState().conversations.find((c) => c.id === 'c1')?.isPinned).toBe(true);
  items = menuFor(screen, 'c1');
  expect(items.map((item) => item.label)).toContain('Unpin from top');

  // Rename through the shared dialog rendered by the sidebar.
  act(() => { items.find((item) => item.label === 'Rename')!.onPress(); });
  expect(screen.getByTestId('chat-rename-input')).toBeTruthy();
  fireEvent.changeText(screen.getByTestId('chat-rename-input'), 'Madrid trip');
  fireEvent.press(screen.getByLabelText('Save'));
  expect(useChatStore.getState().conversations[0].title).toBe('Madrid trip');

  // Move to project through the shared project picker.
  act(() => { menuFor(screen, 'c1').find((item) => item.label === 'Move to project')!.onPress(); });
  expect(await screen.findByTestId('chat-move-dialog')).toBeTruthy();
  fireEvent.press(await screen.findByTestId('chat-move-project-p1'));
  expect(useChatStore.getState().conversations[0].projectId).toBe('p1');
  screen.unmount();
});

it('keeps private chats safe in the sidebar menu', () => {
  useChatStore.setState({ conversations: [chat({ id: 'priv', title: 'Private notes', isPrivate: true })] } as never);
  const screen = render(<DesktopSidebar />);
  const labels = menuFor(screen, 'priv').map((item) => item.label);
  expect(labels).toContain('Rename');
  expect(labels).toContain('Delete');
  expect(labels).not.toContain('Move to project');
  screen.unmount();
});

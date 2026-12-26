/**
 * The Windows Home: a compact desktop dashboard with a slim quick-action row and plain panels, not the phone launcher.
 * Each quick action and panel rows open the same screens as the phone Home.
 */
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { DesktopHomeScreen } from '../../../src/windowsHost/DesktopHomeScreen';
import { useChatStore } from '../../../src/stores/chatStore';
import { useProjectStore } from '../../../src/stores/projectStore';

const nav = () => ({ navigate: jest.fn() });

it('shows compact quick actions and panels that open the right screens', () => {
  const navigation = nav();
  const view = render(<DesktopHomeScreen navigation={navigation} />);
  expect(view.getByTestId('desktop-home')).toBeTruthy();
  expect(view.getByTestId('desktop-home-models-panel')).toBeTruthy();
  expect(view.getByTestId('desktop-home-chats-panel')).toBeTruthy();
  expect(view.getByTestId('desktop-home-projects-panel')).toBeTruthy();
  fireEvent.press(view.getByTestId('desktop-home-new-chat'));
  expect(navigation.navigate).toHaveBeenCalledWith('Chat');
  fireEvent.press(view.getByTestId('desktop-home-new-project'));
  expect(navigation.navigate).toHaveBeenCalledWith('ProjectEdit', {});
  fireEvent.press(view.getByTestId('desktop-home-settings'));
  expect(navigation.navigate).toHaveBeenCalledWith('SettingsTab');
  fireEvent.press(view.getByTestId('desktop-home-chats-panel-action'));
  expect(navigation.navigate).toHaveBeenCalledWith('ChatsTab');
});

it('lists recent chats and projects from the stores and opens them from the panel rows', () => {
  useChatStore.setState({ conversations: [
    { id: 'c1', title: 'Trip plan', messages: [], modelId: 'm', createdAt: '2026-01-01', updatedAt: '2026-01-02' } as never,
  ] });
  useProjectStore.setState({ projects: [
    { id: 'p1', name: 'App rewrite', kind: 'coding', createdAt: '2026-01-01', updatedAt: '2026-01-02' } as never,
  ] });
  const navigation = nav();
  const view = render(<DesktopHomeScreen navigation={navigation} />);
  expect(view.getByText('Trip plan')).toBeTruthy();
  expect(view.getByText('App rewrite')).toBeTruthy();
  fireEvent.press(view.getByTestId('desktop-home-chat-c1'));
  expect(navigation.navigate).toHaveBeenCalledWith('Chat', { conversationId: 'c1' });
  fireEvent.press(view.getByTestId('desktop-home-project-p1'));
  expect(navigation.navigate).toHaveBeenCalledWith('ProjectDetail', { projectId: 'p1' });
});

it('shows the in-app Widgets workspace on Windows even without home-screen placement', () => {
  (globalThis as { atlasHost?: unknown }).atlasHost = {};
  try {
    const navigation = nav();
    const view = render(<DesktopHomeScreen navigation={navigation} />);
    expect(view.getByTestId('desktop-home-explore-code')).toBeTruthy();
    fireEvent.press(view.getByTestId('desktop-home-explore-widgets'));
    expect(navigation.navigate).toHaveBeenCalledWith('WidgetStudio');
  } finally {
    delete (globalThis as { atlasHost?: unknown }).atlasHost;
  }
});

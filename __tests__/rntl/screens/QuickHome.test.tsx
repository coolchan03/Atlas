import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { QuickHomeScreen } from '../../../src/screens/HomeScreen/QuickHome';

it('the Simple, Compact and Colorful home offers the daily briefing, and no Presentations', () => {
  const parentNavigate = jest.fn();
  const navigation = { navigate: jest.fn(), getParent: () => ({ navigate: parentNavigate }) };
  const view = render(<QuickHomeScreen navigation={navigation} mode="simple" />);
  expect(view.queryByTestId('quick-home-presentations')).toBeNull();
  fireEvent.press(view.getByTestId('quick-home-brief'));
  expect(parentNavigate).toHaveBeenCalledWith('DailyBrief');
});

it('Focus shows only chat, learn and the briefing; Grid shows every tile', () => {
  const navigation = { navigate: jest.fn(), getParent: () => ({ navigate: jest.fn() }) };
  const focus = render(<QuickHomeScreen navigation={navigation} mode="focus" />);
  expect(focus.getByTestId('quick-home-chat')).toBeTruthy();
  expect(focus.getByTestId('quick-home-language')).toBeTruthy();
  expect(focus.queryByTestId('quick-home-models')).toBeNull();
  const grid = render(<QuickHomeScreen navigation={navigation} mode="grid" />);
  expect(grid.getByTestId('quick-home-models')).toBeTruthy();
});

it('names the tiles clearly: models to get, a model to load, a language or a topic to learn', () => {
  const navigation = { navigate: jest.fn(), getParent: () => ({ navigate: jest.fn() }) };
  const view = render(<QuickHomeScreen navigation={navigation} mode="simple" />);
  expect(view.getByText('Get models')).toBeTruthy();
  expect(view.getByText('Load a model')).toBeTruthy();
  expect(view.getByText('Learn a language')).toBeTruthy();
  expect(view.getByText('Learn a topic')).toBeTruthy();
});

it('shows only the core tiles on a fresh Home, and a starred tool is added', () => {
  const { useAppStore } = require('../../../src/stores/appStore');
  useAppStore.getState().updateSettings({ homeTiles: undefined });
  const navigation = { navigate: jest.fn(), getParent: () => ({ navigate: jest.fn() }) };
  const view = render(<QuickHomeScreen navigation={navigation} mode="simple" />);
  expect(view.getByTestId('quick-home-chat')).toBeTruthy();
  expect(view.getByTestId('quick-home-settings')).toBeTruthy();
  expect(view.queryByTestId('quick-home-jobs')).toBeNull();
  expect(view.queryByTestId('quick-home-journal')).toBeNull();
  fireEvent.press(view.getByTestId('home-customize'));
  fireEvent.press(view.getByTestId('tile-fav-jobs'));
  fireEvent.press(view.getByTestId('home-customize')); // Done
  expect(view.getByTestId('quick-home-jobs')).toBeTruthy();
  expect(useAppStore.getState().settings.homeTiles?.favorites).toContain('jobs');
});

it('keeps the emergency and other optional tools off Home until they are favorited or shown under Customize', () => {
  const { useAppStore } = require('../../../src/stores/appStore');
  useAppStore.getState().updateSettings({ homeTiles: undefined });
  const parentNavigate = jest.fn();
  const navigation = { navigate: jest.fn(), getParent: () => ({ navigate: parentNavigate }) };
  const view = render(<QuickHomeScreen navigation={navigation} mode="simple" />);
  expect(view.queryByTestId('quick-home-emergency')).toBeNull();
  expect(view.queryByTestId('quick-home-teach')).toBeNull();
  fireEvent.press(view.getByTestId('home-customize'));
  fireEvent.press(view.getByTestId('tile-fav-teach'));
  fireEvent.press(view.getByTestId('tile-toggle-emergency'));
  fireEvent.press(view.getByTestId('home-customize')); // Done
  expect(view.getByTestId('quick-home-teach')).toBeTruthy();
  fireEvent.press(view.getByTestId('quick-home-teach'));
  expect(parentNavigate).toHaveBeenCalledWith('TeachList');
  fireEvent.press(view.getByTestId('quick-home-emergency'));
  expect(parentNavigate).toHaveBeenCalledWith('Emergency');
});

it('opens the consolidated hubs for knowledge, files and documents tiles', () => {
  const { useAppStore } = require('../../../src/stores/appStore');
  useAppStore.getState().updateSettings({ homeTiles: undefined });
  const parentNavigate = jest.fn();
  const navigation = { navigate: jest.fn(), getParent: () => ({ navigate: parentNavigate }) };
  const view = render(<QuickHomeScreen navigation={navigation} mode="simple" />);
  fireEvent.press(view.getByTestId('home-customize'));
  fireEvent.press(view.getByTestId('tile-fav-textbook'));
  fireEvent.press(view.getByTestId('tile-fav-folders'));
  fireEvent.press(view.getByTestId('tile-fav-documents-workspace'));
  fireEvent.press(view.getByTestId('home-customize'));
  fireEvent.press(view.getByTestId('quick-home-textbook'));
  expect(parentNavigate).toHaveBeenCalledWith('KnowledgeLibrary');
  fireEvent.press(view.getByTestId('quick-home-folders'));
  expect(parentNavigate).toHaveBeenCalledWith('FilesFolders');
  fireEvent.press(view.getByTestId('quick-home-documents-workspace'));
  expect(parentNavigate).toHaveBeenCalledWith('DocumentsData');
  expect(view.getByText('Documents & data')).toBeTruthy();
  expect(view.getByText('Files & folders')).toBeTruthy();
});

it('a widget the person makes is a tile in the list like Music Studio, with the icon they chose, and opens what it points to', () => {
  const { useHomeShortcuts } = require('../../../src/screens/HomeScreen/homeShortcutStore');
  useHomeShortcuts.setState({ shortcuts: [
    { id: 'w1', title: 'Morning news', action: 'daily-brief', icon: 'coffee' },
    { id: 'w2', title: 'Compass', action: 'compass' },
  ] });
  const parentNavigate = jest.fn();
  const navigation = { navigate: jest.fn(), getParent: () => ({ navigate: parentNavigate }) };
  const view = render(<QuickHomeScreen navigation={navigation} mode="simple" />);
  const tile = view.getByTestId('quick-home-widget-w1');
  expect(view.getAllByText('Morning news').length).toBe(1); // only the tile: its row under "My home widgets" (edit, remove) appears when Customize is pressed
  fireEvent.press(view.getByTestId('home-customize'));
  expect(view.getAllByText('Morning news').length).toBe(2);
  fireEvent.press(view.getByTestId('home-customize'));
  // The built-in tiles and the widget tiles are in one list; the widgets come after them.
  const all = view.getAllByTestId(/^quick-home-/).map((n: any) => n.props.testID);
  expect(all.indexOf('quick-home-widget-w1')).toBeGreaterThan(all.indexOf('quick-home-settings'));
  expect(tile.findAll((n: any) => n.props?.name === 'coffee').length).toBeGreaterThan(0);
  // With no icon chosen, the one that suits what it does is used.
  expect(view.getByTestId('quick-home-widget-w2').findAll((n: any) => n.props?.name === 'compass').length).toBeGreaterThan(0);
  fireEvent.press(tile);
  expect(parentNavigate).toHaveBeenCalledWith('DailyBrief', undefined);
  useHomeShortcuts.setState({ shortcuts: [] });
});

it('says messages go to the server when a remote model is active', () => {
  const { useRemoteServerStore } = require('../../../src/stores/remoteServerStore');
  const original = useRemoteServerStore.getState();
  useRemoteServerStore.setState({
    servers: [], serverHealth: {}, discoveredModels: { srv: [{ id: 'remote-1', name: 'Remote model' }] },
    activeServerId: 'srv', activeRemoteTextModelId: 'remote-1', activeRemoteImageModelId: null,
  });
  try {
    const view = render(<QuickHomeScreen navigation={{ navigate: jest.fn(), getParent: () => ({ navigate: jest.fn() }) }} mode="colorful" />);
    const note = view.getByTestId('home-privacy-note');
    expect(note).toHaveTextContent(/remote model is active/i);
    expect(note).toHaveTextContent(/go to its server/i);
  } finally {
    useRemoteServerStore.setState({
      servers: original.servers, serverHealth: original.serverHealth, discoveredModels: original.discoveredModels,
      activeServerId: original.activeServerId, activeRemoteTextModelId: original.activeRemoteTextModelId, activeRemoteImageModelId: original.activeRemoteImageModelId,
    });
  }
});

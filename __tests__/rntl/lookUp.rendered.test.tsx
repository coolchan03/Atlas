import React from 'react';
import { Clipboard, NativeModules } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { LookUpScreen } from '../../src/lookup/LookUpScreen';
import { takeForChat } from '../../src/lookup/lookupBox';
import { useAppStore, useChatStore } from '../../src/stores';

const mockReplace = jest.fn();
let mockParams: Record<string, unknown> = {};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ replace: mockReplace, navigate: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: mockParams }),
}));

const lines = [
  { text: 'Golden Gate Bridge', left: 0.1, top: 0.1, width: 0.5, height: 0.05 },
  { text: 'San Francisco, CA', left: 0.1, top: 0.2, width: 0.4, height: 0.05 },
  { text: 'Open 24 hours', left: 0.1, top: 0.8, width: 0.3, height: 0.05 },
];

let native: { size: jest.Mock; crop: jest.Mock; readText: jest.Mock };
beforeEach(() => {
  mockReplace.mockReset();
  mockParams = { picture: { uri: 'content://shots/1', mime: 'image/png' } };
  native = {
    size: jest.fn().mockResolvedValue({ width: 1000, height: 2000 }),
    crop: jest.fn().mockResolvedValue({ uri: 'file:///files/attachments/lookup-1.jpg', width: 400, height: 300 }),
    readText: jest.fn().mockResolvedValue({ width: 1000, height: 2000, lines }),
  };
  (NativeModules as any).AtlasImageCrop = native;
  useAppStore.setState({ activeModelId: 'model-a' } as never);
  jest.spyOn(Clipboard, 'setString').mockImplementation(() => undefined);
});

it('cuts the whole picture, opens a chat that asks what it is, and holds the picture for it', async () => {
  const screen = render(<LookUpScreen />);
  fireEvent.press(screen.getByTestId('lookup-whole'));
  await waitFor(() => expect(mockReplace).toHaveBeenCalled());
  expect(native.crop).toHaveBeenCalledWith('content://shots/1', { left: 0, top: 0, width: 1, height: 1 });
  const [route, params] = mockReplace.mock.calls[0];
  expect(route).toBe('Chat');
  expect(params.starter).toMatch(/search the web/);
  expect(useChatStore.getState().conversations.some((c: { id: string }) => c.id === params.conversationId)).toBe(true);
  expect(takeForChat(params.conversationId)).toEqual({ uri: 'file:///files/attachments/lookup-1.jpg', width: 400, height: 300 });
});

it('reads the words once, selects lines by tapping, keeps reading order, and copies them', async () => {
  const screen = render(<LookUpScreen />);
  await act(async () => { fireEvent(screen.getByTestId('lookup-frame'), 'layout', { nativeEvent: { layout: { width: 400, height: 800 } } }); });
  fireEvent.press(screen.getByTestId('lookup-mode-text'));
  await waitFor(() => expect(screen.getByTestId('lookup-line-2')).toBeTruthy());
  expect(screen.getByTestId('lookup-copy').props.accessibilityState?.disabled).toBe(true);
  fireEvent.press(screen.getByTestId('lookup-line-2'));
  fireEvent.press(screen.getByTestId('lookup-line-0'));
  expect(screen.getByTestId('lookup-selected-text').props.children).toBe('Golden Gate Bridge\nOpen 24 hours');
  fireEvent.press(screen.getByTestId('lookup-copy'));
  expect(Clipboard.setString).toHaveBeenCalledWith('Golden Gate Bridge\nOpen 24 hours');
  expect(screen.getByTestId('lookup-text-status').props.children).toBe('Copied 2 lines.');
  fireEvent.press(screen.getByTestId('lookup-mode-box'));
  fireEvent.press(screen.getByTestId('lookup-mode-text'));
  expect(native.readText).toHaveBeenCalledTimes(1);
});

it('selects all, clears, and searches the selected words in a new chat', async () => {
  const screen = render(<LookUpScreen />);
  fireEvent.press(screen.getByTestId('lookup-mode-text'));
  await waitFor(() => expect(screen.getByTestId('lookup-line-0')).toBeTruthy());
  fireEvent.press(screen.getByTestId('lookup-select-all'));
  expect(screen.getByTestId('lookup-selected-text').props.children).toBe('Golden Gate Bridge\nSan Francisco, CA\nOpen 24 hours');
  fireEvent.press(screen.getByTestId('lookup-search-text'));
  const [route, params] = mockReplace.mock.calls[0];
  expect(route).toBe('Chat');
  expect(params.starter).toBe('Search the web for "Golden Gate Bridge San Francisco, CA Open 24 hours" and tell me what it is, with the source of each fact.');
});

it('says so when the picture has no words', async () => {
  native.readText.mockResolvedValue({ width: 1, height: 1, lines: [] });
  const screen = render(<LookUpScreen />);
  fireEvent.press(screen.getByTestId('lookup-mode-text'));
  await waitFor(() => expect(screen.getByTestId('lookup-text-status').props.children).toBe('No words were found in this picture.'));
});

it('offers to choose a picture when opened without one', () => {
  mockParams = {};
  const screen = render(<LookUpScreen />);
  expect(screen.getByTestId('lookup-empty')).toBeTruthy();
  expect(screen.getByTestId('lookup-choose')).toBeTruthy();
  expect(screen.getByTestId('lookup-steps')).toBeTruthy();
});

it('shows words shared from the assistant, and searches or copies them', () => {
  mockParams = { text: 'Golden Gate Bridge' };
  const screen = render(<LookUpScreen />);
  expect(screen.getByTestId('lookup-initial-text')).toBeTruthy();
  expect(screen.getByText('Golden Gate Bridge')).toBeTruthy();
  fireEvent.press(screen.getByTestId('lookup-initial-copy'));
  expect(Clipboard.setString).toHaveBeenCalledWith('Golden Gate Bridge');
  fireEvent.press(screen.getByTestId('lookup-initial-search'));
  const [route, params] = mockReplace.mock.calls[0];
  expect(route).toBe('Chat');
  expect(params.starter).toMatch(/Search the web for "Golden Gate Bridge"/);
});

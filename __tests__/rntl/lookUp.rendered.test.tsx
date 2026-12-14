import React from 'react';
import { NativeModules } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { LookUpScreen } from '../../src/lookup/LookUpScreen';
import { takeForChat } from '../../src/lookup/lookupBox';
import { useAppStore, useChatStore } from '../../src/stores';

const mockReplace = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ replace: mockReplace, navigate: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: { picture: { uri: 'content://shots/1', mime: 'image/png' } } }),
}));

it('cuts the whole picture, opens a chat that asks what it is, and holds the picture for it', async () => {
  const crop = jest.fn().mockResolvedValue({ uri: 'file:///cache/lookup-1.jpg', width: 400, height: 300 });
  (NativeModules as any).AtlasImageCrop = { crop };
  useAppStore.setState({ activeModelId: 'vision-model' } as never);
  const screen = render(<LookUpScreen />);
  expect(screen.getByTestId('lookup-part').props.accessibilityState?.disabled ?? true).toBeTruthy();
  fireEvent.press(screen.getByTestId('lookup-whole'));
  await waitFor(() => expect(mockReplace).toHaveBeenCalled());
  expect(crop).toHaveBeenCalledWith('content://shots/1', { left: 0, top: 0, width: 1, height: 1 });
  const [route, params] = mockReplace.mock.calls[0];
  expect(route).toBe('Chat');
  expect(params.starter).toMatch(/search the web/);
  expect(useChatStore.getState().conversations.some((c: { id: string }) => c.id === params.conversationId)).toBe(true);
  expect(takeForChat(params.conversationId)).toEqual({ uri: 'file:///cache/lookup-1.jpg', width: 400, height: 300 });
});

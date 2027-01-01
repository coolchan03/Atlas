/**
 * On a wide layout the side rail lists the most recent chats, and a tap opens one.
 */
import React from 'react';
import { Dimensions } from 'react-native';
import { render, fireEvent } from '@testing-library/react-native';
import { SideRail } from '../../../src/components/SideRail';
import { useChatStore } from '../../../src/stores';

const noop = () => undefined;

it('lists recent chats on a wide layout and opens one when tapped', () => {
  jest.spyOn(Dimensions, 'get').mockReturnValue({ width: 1024, height: 768, scale: 1, fontScale: 1 });
  useChatStore.setState({
    conversations: [
      { id: 'old', title: 'Older chat', messages: [], updatedAt: '2026-01-01T00:00:00Z', modelId: 'm' },
      { id: 'new', title: 'Newest chat', messages: [], updatedAt: '2026-03-01T00:00:00Z', modelId: 'm' },
    ],
  } as never);

  const onOpenChat = jest.fn();
  const screen = render(<SideRail onNewChat={noop} onOpenChat={onOpenChat} onOpenProjects={noop} />);

  expect(screen.getByText('Newest chat')).toBeTruthy();
  expect(screen.getByText('Older chat')).toBeTruthy();
  expect(screen.getByText('Recent chats').props.accessibilityRole).toBe('header');
  expect(screen.getByLabelText('Open chat Newest chat').props.accessibilityRole).toBe('button');
  fireEvent.press(screen.getByTestId('side-rail-chat-new'));
  expect(onOpenChat).toHaveBeenCalledWith('new');
});

it('shows a first-class Agent mode button on the rail, next to Coding mode', () => {
  jest.spyOn(Dimensions, 'get').mockReturnValue({ width: 1024, height: 768, scale: 1, fontScale: 1 });
  useChatStore.setState({ conversations: [] } as never);
  const onAgent = jest.fn();
  const screen = render(<SideRail embedded onNewChat={noop} onOpenChat={noop} onOpenProjects={noop} onCodingMode={noop} onAgentMode={onAgent} />);
  expect(screen.getByText('Agent mode')).toBeTruthy();
  fireEvent.press(screen.getByTestId('side-rail-agent'));
  expect(onAgent).toHaveBeenCalled();
});

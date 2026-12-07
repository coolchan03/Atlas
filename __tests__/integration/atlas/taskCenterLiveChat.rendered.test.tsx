/**
 * Task center: while a chat reply is being written, its newest words show on screen with a Stop button that stops that reply.
 * Real chat store; the model service's stop is the only thing spied on.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

it('shows the newest words of a reply being written, and Stop stops it', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { TaskCenterScreen } = require('../../../src/tasks/TaskCenterScreen');
  const { useChatStore } = require('../../../src/stores');
  const { generationService } = require('../../../src/services/generationService');
  const stop = jest.spyOn(generationService, 'stopGeneration').mockResolvedValue(undefined);

  const id = useChatStore.getState().createConversation('m1', 'Trip plan');
  useChatStore.setState({ isStreaming: true, streamingForConversationId: id, streamingMessage: 'Day one starts at the harbour with coffee.' });

  const view = rtl.render(React.createElement(TaskCenterScreen));
  expect(view.getByTestId('live-chat-text').props.children).toContain('harbour with coffee');
  expect(view.getByText('Trip plan')).toBeTruthy();

  rtl.fireEvent.press(view.getByTestId('live-chat-stop'));
  expect(stop).toHaveBeenCalled();
});

it('hides the live card when no reply is being written', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { TaskCenterScreen } = require('../../../src/tasks/TaskCenterScreen');
  const { useChatStore } = require('../../../src/stores');
  useChatStore.setState({ isStreaming: false, streamingMessage: '', streamingForConversationId: null });
  const view = rtl.render(React.createElement(TaskCenterScreen));
  expect(view.queryByTestId('live-chat')).toBeNull();
});

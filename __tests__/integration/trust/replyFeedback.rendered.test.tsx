/**
 * Feedback on a reply is saved for review and shows in the review list. Nothing changes until the person approves it.
 * Fakes only the native boundary; the reply, the feedback buttons and Approvals are the real components.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

it('saves "Wrong" from the reply menu to the review list, and only an approval adds the rule', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { ChatMessage } = require('../../../src/components/ChatMessage');
  const { createAssistantMessage } = require('../../utils/factories');
  const { ApprovalsScreen } = require('../../../src/screens/ApprovalsScreen');
  const { useReplyFeedback } = require('../../../src/services/replyFeedback');
  const { useChatStore } = require('../../../src/stores/chatStore');

  const conversationId = useChatStore.getState().createConversation('m1', 'Personal chat');
  const message = createAssistantMessage('The office opens at 9.');
  const reply = rtl.render(React.createElement(ChatMessage, { message, conversationId }));
  // Feedback is in Reply details: press and hold the reply, open Reply details, then choose Wrong.
  rtl.fireEvent(reply.getByTestId('assistant-message'), 'longPress');
  rtl.fireEvent.press(reply.getByTestId('action-reply-details'));
  await rtl.act(async () => { rtl.fireEvent.press(reply.getByTestId('action-feedback-wrong')); });
  expect(reply.queryByTestId('reply-feedback-wrong')).toBeNull();
  reply.unmount();

  const screen = rtl.render(React.createElement(ApprovalsScreen));
  const saved = useReplyFeedback.getState().items;
  expect(saved).toHaveLength(1);
  expect(screen.getByText('Wrong')).toBeTruthy();
  expect(screen.getByText('The office opens at 9.')).toBeTruthy();
  expect(useReplyFeedback.getState().rules).toEqual([]);

  await rtl.act(async () => { rtl.fireEvent.press(screen.getByTestId(`feedback-approve-${saved[0].id}`)); });
  expect(useReplyFeedback.getState().rules).toHaveLength(1);
  expect(screen.getByTestId('feedback-empty')).toBeTruthy();
  expect(screen.getAllByText('Open Chats').length).toBeGreaterThan(0);

  // Falsify: a reject that lands after the approval (a double tap) cannot undo it.
  useReplyFeedback.getState().reject(saved[0].id);
  expect(useReplyFeedback.getState().items[0].status).toBe('approved');
  expect(useReplyFeedback.getState().rules).toHaveLength(1);
});

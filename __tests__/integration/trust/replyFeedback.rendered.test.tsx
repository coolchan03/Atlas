/**
 * Feedback on a reply is saved for review and shows in the review list. Nothing changes until the person approves it.
 * Fakes only the native boundary; the reply, the feedback buttons and Approvals are the real components.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

it('saves "Wrong" on a reply to the review list, and only an approval adds the rule', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { ChatMessage } = require('../../../src/components/ChatMessage');
  const { createAssistantMessage } = require('../../utils/factories');
  const { ApprovalsScreen } = require('../../../src/screens/ApprovalsScreen');
  const { useReplyFeedback } = require('../../../src/services/replyFeedback');

  const message = createAssistantMessage('The office opens at 9.');
  const reply = rtl.render(React.createElement(ChatMessage, { message }));
  await rtl.act(async () => { rtl.fireEvent.press(reply.getByTestId('reply-feedback-wrong')); });
  expect(reply.getByTestId('reply-feedback-saved')).toBeTruthy();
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

  // Falsify: a reject that lands after the approval (a double tap) cannot undo it.
  useReplyFeedback.getState().reject(saved[0].id);
  expect(useReplyFeedback.getState().items[0].status).toBe('approved');
  expect(useReplyFeedback.getState().rules).toHaveLength(1);
});

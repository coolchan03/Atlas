/**
 * Regression for the missing first message: a new chat switches to its conversation id before the message list has
 * measured its content. The list scroll reset marks the scroll as done, and the reveal must still happen when the
 * first real content height arrives, or the FlatList stays hidden at opacity 0.
 */
import { messageListContentAction } from '../../../../src/screens/ChatScreen/ChatMessageArea';

describe('message list reveal on first content', () => {
  it('reveals and scrolls on the first layout of a chat', () => {
    expect(messageListContentAction({ ready: false, height: 320, scrolled: false, nearBottom: true }))
      .toEqual({ reveal: true, scrollToEnd: true, markScrolled: true });
  });

  it('still reveals when a chat switch already scrolled the list before content arrived', () => {
    expect(messageListContentAction({ ready: false, height: 320, scrolled: true, nearBottom: true }))
      .toEqual({ reveal: true, scrollToEnd: true, markScrolled: false });
  });

  it('does not reveal for zero height and stops asking once the list is ready', () => {
    expect(messageListContentAction({ ready: false, height: 0, scrolled: true, nearBottom: true }).reveal).toBe(false);
    expect(messageListContentAction({ ready: true, height: 500, scrolled: true, nearBottom: false }))
      .toEqual({ reveal: false, scrollToEnd: false, markScrolled: false });
  });
});

/** Hidden tool-call writing counts as progress, so a long file is not mistaken for a stalled model. */
import { noteReplyToken, resetReplyProgress, useReplyProgress } from '../../../src/services/progress/replyProgress';
import { startStallWatchdog, toolTurnStallLimit } from '../../../src/services/generationWatchdog';
import { selectChatStage } from '../../../src/screens/ChatScreen/statusStrip';

beforeEach(() => resetReplyProgress());

it('names the file being written and keeps the watchdog from stopping it', () => {
  jest.useFakeTimers();
  const onStall = jest.fn();
  const stop = startStallWatchdog({ signature: () => String(useReplyProgress.getState().tokens), onStall });
  for (const piece of ['<tool_call>{"name":"write_file","arguments":{"', 'path":"site/', 'index.html","content":"']) noteReplyToken(piece);
  expect(useReplyProgress.getState().file).toBe('site/index.html');
  for (let minute = 0; minute < 40; minute += 1) {
    for (let i = 0; i < 8; i += 1) noteReplyToken('<p>');
    jest.advanceTimersByTime(60_000);
  }
  expect(onStall).not.toHaveBeenCalled();
  jest.advanceTimersByTime(21 * 60_000);
  expect(onStall).toHaveBeenCalledTimes(1);
  stop();
  jest.useRealTimers();
});

it('says what is being written and how much', () => {
  expect(selectChatStage({ generating: true, writingFile: 'index.html', replyTokens: 400 }))
    .toEqual({ key: 'writing-file', label: 'Writing index.html', detail: 'about 300 words so far' });
  expect(selectChatStage({ generating: true, replyTokens: 40 })?.label).toBe('Working on the reply');
});

it('allows a longer silence only for the runtime that reports nothing while writing a tool call', () => {
  expect(toolTurnStallLimit('litert')).toBeGreaterThan(5 * 60 * 1000);
  expect(toolTurnStallLimit('llama')).toBeUndefined();
});

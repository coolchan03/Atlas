/** A reply from a server keeps the screen on for as long as it takes, whichever part of the app asked for it. */
import { installRemoteModel, installRemoteStream } from '../harness/remoteHarness';
import { generateStandalone } from '../../src/services/engines';
import { screenAwakeReasons } from '../../src/atlasTools/runtimePower';

it('holds the screen while a server model answers and lets go afterwards', async () => {
  await installRemoteModel({ name: 'LM Studio', endpoint: 'http://localhost:1234' });
  installRemoteStream(['data: {"choices":[{"delta":{"content":"Hi"}}]}\n\n', 'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n', 'data: [DONE]\n\n'].join(''));
  const during: string[][] = [];
  const answer = await generateStandalone([{ id: 'u', role: 'user', content: 'Hello', timestamp: 1 }], () => during.push(screenAwakeReasons()));
  expect(answer).toBe('Hi');
  expect(during[0]?.some((reason) => reason.startsWith('run:server-model'))).toBe(true);
  expect(screenAwakeReasons()).toEqual([]);
});

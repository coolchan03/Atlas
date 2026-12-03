import { liveCameraActive, registerLiveCameraCheck } from '../../../src/atlasVoice/liveCameraActivity';

test('no live camera is reported before the camera session registers its check', () => {
  expect(liveCameraActive('conversation-1')).toBe(false);
});

test('once registered, the session answers for each conversation', () => {
  registerLiveCameraCheck((id) => id === 'conversation-1');
  expect(liveCameraActive('conversation-1')).toBe(true);
  expect(liveCameraActive('conversation-2')).toBe(false);
});

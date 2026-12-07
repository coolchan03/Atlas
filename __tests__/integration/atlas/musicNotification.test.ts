/**
 * The phone's media notification for music: the title, looping and live are shown, the seek bar follows the track, and a paused
 * track keeps its controls. Uses the real music stores; fakes only the native media module (the device boundary).
 */
import { installNativeBoundary } from '../../harness/nativeBoundary';

beforeEach(() => {
  installNativeBoundary({ fs: true });
});

it('shows the track with looping and live, and moves the seek bar while it plays', () => {
  jest.useFakeTimers();
  const { NativeModules } = require('react-native');
  const native = { show: jest.fn(), hide: jest.fn(), keepAlive: jest.fn(), setProgress: jest.fn(), addListener: jest.fn(), removeListeners: jest.fn() };
  NativeModules.AtlasMediaControls = native;
  const { useMusicPlayback } = require('../../../src/music/backgroundPlayer');
  const { useMusicLibrary } = require('../../../src/music/library');
  const { connectMusicControls } = require('../../../src/music/musicControls');
  connectMusicControls();

  useMusicLibrary.setState({ loop: true, background: true });
  useMusicPlayback.setState({ current: { id: 't1', title: 'White noise', path: '/x.wav', seconds: 180 }, playing: true, paused: false });
  expect(native.show).toHaveBeenLastCalledWith('White noise', 'Atlas Music Studio · Looping', true);
  expect(native.keepAlive).toHaveBeenLastCalledWith(true);

  jest.advanceTimersByTime(2000);
  expect(native.setProgress).toHaveBeenLastCalledWith(expect.any(Number), 180000, true);

  useMusicPlayback.setState({ current: { id: 't2', title: 'Ocean', path: '/y.wav' }, playing: true, paused: false });
  expect(native.show).toHaveBeenLastCalledWith('Ocean', 'Atlas Music Studio · Looping · Live', true);
  expect(native.setProgress).toHaveBeenLastCalledWith(expect.any(Number), 0, true);

  useMusicPlayback.setState({ playing: false, paused: true });
  expect(native.show).toHaveBeenLastCalledWith('Ocean', 'Atlas Music Studio · Looping · Live', false);
  // Paused, the app stays in the foreground so the notification's Play button still reaches it.
  expect(native.keepAlive).toHaveBeenLastCalledWith(true);

  useMusicLibrary.setState({ background: false });
  expect(native.keepAlive).toHaveBeenLastCalledWith(false);
  jest.useRealTimers();
});

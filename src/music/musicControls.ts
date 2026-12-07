/**
 * Music in the phone's media controls and in the background. While a track plays or is paused, the notification shows its title with
 * previous, play or pause, next, and a seek bar (where the track has a length). Presses (and a headset or lock-screen button) drive the
 * same player as the screen. While it PLAYS, Atlas asks to be held in the foreground so the music goes on with the screen off or the app
 * closed from the recent apps (if the person left "keep playing in the background" on). The pieces are injected so this is tested
 * without a phone.
 */
import { NativeEventEmitter, NativeModules } from 'react-native';
import { claimMedia, ownsMedia, releaseMedia } from '../atlasVoice/mediaOwner';
import { useMusicLibrary } from './library';
import { instrumentalPlayer, useMusicPlayback } from './backgroundPlayer';
import logger from '../utils/logger';

export interface MusicNative {
  show: (title: string, text: string, playing: boolean) => void;
  hide: () => void;
  keepAlive?: (on: boolean) => void;
  /** Where the track is, for the seek bar, in milliseconds. A duration of 0 means it has no length (live): no bar is shown. */
  setProgress?: (positionMs: number, durationMs: number, playing: boolean) => void;
}
interface PlaybackView { current: { title: string; seconds?: number } | null; playing: boolean; paused: boolean; looping?: boolean }
interface ControlledPlayer {
  getState: () => PlaybackView;
  subscribe: (listener: () => void) => () => void;
  play: () => void; pause: () => void; stop: () => void; next: () => void; previous: () => void;
  position: () => number;
  seek: (seconds: number) => void;
}

/** How often the seek bar is moved while a track plays. */
export const PROGRESS_TICK_MS = 1000;

/** What the notification says, or null when no track is loaded. Looping and live (no length) are said in words. */
export function musicNotification(s: PlaybackView): { title: string; text: string; playing: boolean } | null {
  if (!s.current || (!s.playing && !s.paused)) return null;
  const tags = [s.looping ? 'Looping' : '', s.current.seconds ? '' : 'Live'].filter(Boolean);
  return { title: s.current.title || 'Music', text: ['Atlas Music Studio', ...tags].join(' · '), playing: s.playing };
}

export function startMusicControls(player: ControlledPlayer, native: MusicNative, keepInBackground: () => boolean): { press: (a: string, position?: number) => void; stop: () => void } {
  let last = '';
  let timer: ReturnType<typeof setInterval> | null = null;
  const stopTimer = () => { if (timer) clearInterval(timer); timer = null; };
  const pushProgress = () => {
    const state = player.getState();
    if (!state.current) return;
    native.setProgress?.(player.position() * 1000, (state.current.seconds ?? 0) * 1000, state.playing);
  };
  const sync = () => {
    const state = player.getState();
    const n = musicNotification(state);
    // Held in the foreground while a track is loaded (playing OR paused): once paused, the app could be frozen or killed, and then the
    // notification's Play button has nothing to reach. Let go only when there is no music or background play is switched off.
    const hold = !!n && keepInBackground();
    const key = JSON.stringify([n, hold]);
    if (key === last) return;
    last = key;
    if (n) {
      claimMedia('music');
      native.show(n.title, n.text, n.playing);
      native.keepAlive?.(hold);
      stopTimer();
      if (n.playing) timer = setInterval(pushProgress, PROGRESS_TICK_MS);
      pushProgress();
    } else {
      stopTimer();
      if (releaseMedia('music')) { native.keepAlive?.(false); native.hide(); }
    }
  };
  const off = player.subscribe(sync);
  sync();
  const press = (action: string, position?: number) => {
    const state = player.getState();
    logger.log(`[MUSIC-CTL] ${action} pressed: playing=${state.playing} paused=${state.paused} owner=${ownsMedia('music') ? 'music' : 'other'}`);
    if (!ownsMedia('music')) return; // the reader owns the controls right now
    if (action === 'play') player.play();
    else if (action === 'pause') player.pause();
    else if (action === 'next') player.next();
    else if (action === 'previous') player.previous();
    else if (action === 'stop') player.stop();
    else if (action === 'seek' && typeof position === 'number') player.seek(position / 1000);
  };
  return { press, stop: () => { off(); stopTimer(); if (releaseMedia('music')) { native.keepAlive?.(false); native.hide(); } } };
}

/** Connects the real player to the phone's controls (Android, where the native module exists). Call once at start-up. */
export function connectMusicControls(): void {
  const native = NativeModules.AtlasMediaControls;
  if (!native?.show) return;
  const controls = startMusicControls({
    getState: () => ({ ...useMusicPlayback.getState(), looping: useMusicLibrary.getState().loop }),
    subscribe: (fn) => {
      const a = useMusicPlayback.subscribe(fn);
      const b = useMusicLibrary.subscribe(fn); // the "keep playing in the background" switch and looping
      return () => { a(); b(); };
    },
    // A resume that fails is logged, not dropped: a silent failure here looked like a button that does nothing.
    play: () => { instrumentalPlayer.resume().catch((e: Error) => logger.warn(`[MUSIC-CTL] resume failed: ${e?.message ?? e}`)); },
    pause: () => instrumentalPlayer.pause(),
    stop: () => instrumentalPlayer.stop(),
    next: () => { void instrumentalPlayer.next(); },
    previous: () => { void instrumentalPlayer.previous(); },
    position: () => instrumentalPlayer.position(),
    seek: (seconds) => instrumentalPlayer.seek(seconds),
  }, native, () => useMusicLibrary.getState().background);
  new NativeEventEmitter(native).addListener('AtlasMediaAction', (e: { action: string; position?: number }) => controls.press(e.action, e.position));
}

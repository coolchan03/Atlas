/**
 * Device microphone adapter for song recognition. It requests microphone permission and streams live
 * 16 kHz mono PCM buffers through `onAudioReady` without writing any audio file. Stopping releases the
 * recorder and restores the playback audio session.
 */
import { PermissionsAndroid, Platform } from 'react-native';
import { AudioRecorder } from 'react-native-audio-api';
import { audioSessionManager } from '../../services/audioSessionManager';
import type { MicCapture, MicPermission } from './types';

interface AudioBufferLike {
  getChannelData?: (channel: number) => Float32Array;
}

interface AudioReadyEvent {
  buffer?: AudioBufferLike;
}

interface RecorderEvents {
  onAudioReady?: (config: { sampleRate: number; bufferLength: number; channelCount: number }, callback: (event: AudioReadyEvent) => void) => void;
  clearOnAudioReady?: () => void;
}

interface StartResult {
  status?: string;
  errorMessage?: string;
  error?: string;
}

async function requestMicPermission(): Promise<MicPermission> {
  if (Platform.OS === 'android') {
    try {
      const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO, {
        title: 'Microphone',
        message: 'Song recognition uses the microphone only while you listen. Matching runs on this device.',
        buttonPositive: 'Allow',
        buttonNegative: 'Not now',
      });
      return granted === PermissionsAndroid.RESULTS.GRANTED ? 'granted' : 'denied';
    } catch {
      return 'denied';
    }
  }
  if (Platform.OS === 'ios') {
    const activated = await audioSessionManager.ensureRecordingPermission().catch(() => false);
    return activated ? 'granted' : 'denied';
  }
  return 'unavailable';
}

/** Creates the real microphone capture boundary. Tests inject their own MicCapture instead. */
export function createDeviceMicCapture(): MicCapture {
  let recorder: AudioRecorder | null = null;
  let active = false;

  const release = async (): Promise<void> => {
    active = false;
    const current = recorder;
    recorder = null;
    if (current) {
      try { (current as unknown as RecorderEvents).clearOnAudioReady?.(); } catch { /* not attached */ }
      try { current.stop(); } catch { /* already stopped */ }
    }
    await audioSessionManager.restorePlaybackAfterRecording().catch(() => undefined);
  };

  return {
    requestPermission: requestMicPermission,
    async start(onSamples) {
      if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
        throw new Error('Microphone capture is not available on this build.');
      }
      await audioSessionManager.ensureRecording();
      if (active) await release();
      const next = new AudioRecorder();
      const events = next as unknown as RecorderEvents;
      if (typeof events.onAudioReady !== 'function') {
        throw new Error('Microphone capture is not supported on this device.');
      }
      recorder = next;
      active = true;
      events.onAudioReady({ sampleRate: 16000, bufferLength: 1600, channelCount: 1 }, (event) => {
        if (!active || recorder !== next) return;
        const data = event.buffer?.getChannelData?.(0);
        if (data && data.length) onSamples(new Float32Array(data), 16000);
      });
      try {
        const result = next.start() as unknown as StartResult | undefined;
        if (result && result.status && result.status !== 'success') {
          throw new Error(`Microphone failed to start: ${result.errorMessage ?? result.error ?? result.status}`);
        }
      } catch (error) {
        await release();
        throw error;
      }
    },
    stop: release,
    get active() { return active; },
  };
}

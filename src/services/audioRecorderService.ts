import { logIgnored } from '../utils/logIgnored';
import { AudioRecorder, FileFormat, FileDirectory, BitDepth, IOSAudioQuality, FlacCompressionLevel } from 'react-native-audio-api';
import { PermissionsAndroid, Platform } from 'react-native';
import { audioSessionManager } from './audioSessionManager';
import { NativeTaskError } from './nativeTaskGuard';
import logger from '../utils/logger';

/** Supported formats for llama.rn audio input */
type AudioInputFormat = 'wav' | 'mp3';

class AudioRecorderService {
  private recorder: AudioRecorder | null = null;
  private isRecording = false;
  private startEpoch = 0;
  private starts: Promise<void> = Promise.resolve();
  /** Atlas hands-free mode: receives the loudness (RMS, 0..1) of the mic while recording. */
  private levelListener: ((rms: number) => void) | null = null;

  setLevelListener(fn: ((rms: number) => void) | null): void {
    this.levelListener = fn;
  }

  supportsDirectAudioInput(): boolean {
    return true;
  }

  getFormat(): AudioInputFormat {
    return 'wav';
  }

  async requestPermissions(): Promise<boolean> {
    if (Platform.OS === 'android') {
      try {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
          {
            title: 'Microphone Permission',
            message: 'This app needs microphone access for voice input.',
            buttonPositive: 'OK',
            buttonNegative: 'Cancel',
          },
        );
        return granted === PermissionsAndroid.RESULTS.GRANTED;
      } catch {
        return false;
      }
    }
    return true; // iOS: triggered by AVAudioSession on first use
  }

  startRecording(): Promise<void> {
    const epoch = ++this.startEpoch;
    const work = this.starts.then(() => this.startOnce(epoch));
    this.starts = work.catch(() => undefined);
    return work;
  }

  private async startOnce(epoch: number): Promise<void> {
    const check = () => { if (epoch !== this.startEpoch) throw new NativeTaskError('microphone', 'cancelled', 'Recording start cancelled'); };
    check();
    if (this.isRecording) {
      await this.stopRecording().catch(logIgnored('this.stopRecording()'));
    }
    check();
    const hasPermission = await this.requestPermissions();
    check();
    if (!hasPermission) {
      throw new Error('Microphone permission denied');
    }
    // The recorder needs an active record-capable AVAudioSession. The session is
    // owned by audioSessionManager (the single owner) — it uses playAndRecord so
    // TTS playback can share it, and restores a playback session when recording
    // ends so later playback isn't left on a record session (the silent-playback bug).
    await audioSessionManager.ensureRecording();
    try {
      check();
      const rec = new AudioRecorder();
      // Whisper requires 16 kHz mono int16 PCM.
      // Set sampleRate via preset so the WAV header and data match what whisper.rn expects.
      rec.enableFileOutput({
        format: FileFormat.Wav,
        directory: FileDirectory.Document,
        subDirectory: 'audio-input',
        fileNamePrefix: `input_${Date.now()}`,
        channelCount: 1,
        preset: {
          sampleRate: 16000,
          bitDepth: BitDepth.Bit16,
          bitRate: 256000,
          iosQuality: IOSAudioQuality.High,
          flacCompressionLevel: FlacCompressionLevel.L5,
        },
      });
      if (this.levelListener) {
        // Only attached in hands-free mode, so normal voice notes are untouched if this fails.
        try {
          (rec as any).onAudioReady({ sampleRate: 16000, bufferLength: 1600, channelCount: 1 }, (event: any) => {
            try {
              const data: Float32Array = event.buffer.getChannelData(0);
              let sum = 0;
              for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
              const rms = Math.sqrt(sum / Math.max(1, data.length));
              if (this.recorder === rec && this.isRecording) this.levelListener?.(rms);
            } catch (skippedError) { /* ignore a bad buffer */ logIgnored('audioRecorderService.ts line 103')(skippedError); }
          });
        } catch (err) {
          logger.log(`[AtlasVoice] level metering unavailable: ${String(err)}`);
        }
      }
      this.recorder = rec;
      this.isRecording = true;
      const startResult: any = rec.start();
      if (startResult && startResult.status && startResult.status !== 'success') {
        throw new Error(`Recording failed to start: ${startResult.errorMessage ?? startResult.error ?? startResult.status}`);
      }
    } catch (error) {
      const failed = this.recorder;
      this.recorder = null;
      this.isRecording = false;
      try { (failed as any)?.clearOnAudioReady?.(); failed?.stop(); } catch (skippedError) { /* native start failed */ logIgnored('audioRecorderService.ts line 119')(skippedError); }
      await audioSessionManager.restorePlaybackAfterRecording().catch(() => undefined);
      throw error;
    }
  }

  async stopRecording(): Promise<{ path: string; durationSeconds: number }> {
    if (!this.isRecording || !this.recorder) {
      throw new NativeTaskError('microphone', 'cancelled', 'No active recording');
    }
    const recorder = this.recorder;
    this.isRecording = false;
    this.recorder = null;
    const result = await (async () => {
      try {
        try { (recorder as any).clearOnAudioReady?.(); } catch (skippedError) { /* not attached */ logIgnored('audioRecorderService.ts line 134')(skippedError); }
        return recorder.stop();
      } finally { await audioSessionManager.restorePlaybackAfterRecording().catch(() => undefined); }
    })();
    if (result.status !== 'success') {
      throw new Error('Recording failed to save');
    }
    const path = result.path;
    const durationSeconds = (result as any).duration ?? 0;
    logger.log(`[WIRE-RECORDER] ${JSON.stringify({ platform: Platform.OS, durationSeconds, status: result.status })}`); // [WIRE] real recorder output (voice-note file/duration)
    return { path, durationSeconds };
  }

  cancelRecording(): void {
    this.startEpoch++;
    if (!this.isRecording || !this.recorder) return;
    const recorder = this.recorder;
    this.isRecording = false;
    this.recorder = null;
    try { (recorder as any).clearOnAudioReady?.(); } catch (skippedError) { /* not attached */ logIgnored('audioRecorderService.ts line 153')(skippedError); }
    try { recorder.stop(); } catch (error) { logger.warn('[AudioRecorder] Cancel failed:', error); }
    // Best-effort session restore (fire-and-forget — keep this method sync).
    audioSessionManager.restorePlaybackAfterRecording().catch(logIgnored('audioSessionManager.restorePlaybackAfterRecording()'));
  }

  isCurrentlyRecording(): boolean {
    return this.isRecording;
  }
}

export const audioRecorderService = new AudioRecorderService();

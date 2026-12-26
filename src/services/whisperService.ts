import { logIgnored } from '../utils/logIgnored';
import { initWhisper, WhisperContext, RealtimeTranscribeEvent } from 'whisper.rn';
import { Platform, PermissionsAndroid } from 'react-native';
import RNFS from 'react-native-fs';
import logger from '../utils/logger';
import { audioSessionManager } from './audioSessionManager';
import { audioRecorderService } from './audioRecorderService';
import { NativeTaskError } from './nativeTaskGuard';
import { backgroundDownloadService } from './backgroundDownloadService';
import { useDownloadStore } from '../stores/downloadStore';
import { makeModelKey } from '../utils/modelKey';
import { WHISPER_MODELS, cleanTranscription } from './whisperModels';
import * as whisperModelFiles from './whisperModelFiles';

// Preserve the public model catalog and transcription normalizer exports.
export { WHISPER_MODELS, cleanTranscription } from './whisperModels';

interface TranscriptionResult {
  text: string;
  isCapturing: boolean;
  processTime: number;
  recordingTime: number;
}
type TranscriptionCallback = (result: TranscriptionResult) => void;

class WhisperService {
  private context: WhisperContext | null = null;
  private currentModelPath: string | null = null;

  /**
   * English-only models (file names with ".en") must be told 'en'. Multilingual
   * models auto-detect, so Spanish or French speech is no longer forced into English.
   */
  private defaultLanguage(): string {
    const name = (this.currentModelPath ?? '').split('/').pop()?.toLowerCase() ?? '';
    return /\.en[.-]/.test(name) || name.endsWith('.en.bin') ? 'en' : 'auto';
  }
  private isTranscribing: boolean = false;
  private stopFn: (() => void) | null = null;
  private realtimeEpoch = 0;
  private realtimeStarting = false;
  private isReleasingContext: boolean = false;
  private contextReleasePromise: Promise<void> = Promise.resolve();
  private transcriptionFullyStopped: Promise<void> = Promise.resolve();
  private activeDownloadId: string | null = null;
  // Only cancel a download owned by the model being deleted.
  private activeDownloadModelId: string | null = null;

  getModelsDir(): string { return whisperModelFiles.getModelsDir(); }
  async ensureModelsDirExists(): Promise<void> { return whisperModelFiles.ensureModelsDirExists(); }
  getModelPath(modelId: string): string { return whisperModelFiles.getModelPath(modelId); }
  async isModelDownloaded(modelId: string): Promise<boolean> { return whisperModelFiles.isModelDownloaded(modelId); }

  async downloadModel(modelId: string, onProgress?: (progress: number) => void): Promise<string> {
    const model = WHISPER_MODELS.find(m => m.id === modelId);
    if (!model) throw new Error(`Unknown model: ${modelId}`);
    await this.ensureModelsDirExists();
    const destPath = this.getModelPath(modelId);
    if (await RNFS.exists(destPath)) return destPath;
    logger.log(`[Whisper] Downloading ${model.name} via background download service…`);
    const fileName = `ggml-${modelId}.bin`;
    // Seed progress until native reports the actual download size.
    const totalBytes = model.size * 1024 * 1024;
    const modelKey = makeModelKey(`whisper-${modelId}`, fileName);
    // Publish the canonical queued row before a native download slot opens.
    const QUEUED_PLACEHOLDER_ID = `queued:${modelKey}`;
    useDownloadStore.getState().add({
      modelKey,
      downloadId: QUEUED_PLACEHOLDER_ID,
      modelId: `whisper-${modelId}`,
      fileName,
      quantization: '',
      modelType: 'stt',
      status: 'pending',
      bytesDownloaded: 0,
      totalBytes,
      combinedTotalBytes: totalBytes,
      progress: 0,
      createdAt: Date.now(),
    });
    const { downloadIdPromise, promise } = backgroundDownloadService.downloadFileTo({
      params: {
        url: model.url,
        fileName,
        modelId: `whisper-${modelId}`,
        // Use the canonical model key for deduplication and cancellation.
        modelKey,
        // Classify speech-to-text downloads under Voice.
        modelType: 'stt',
        totalBytes,
        // Catalog sizes are rounded; native strict-size verification would reject valid files.
        // The download URL uses the curated HTTPS source allowlist.
        metadataJson: JSON.stringify({ skipSizeValidation: true }),
      },
      destPath,
      onProgress: onProgress
        ? (bytesDownloaded, total) => {
            onProgress(total > 0 ? bytesDownloaded / total : 0);
          }
        : undefined,
      silent: true,
    });
    try {
      try {
        this.activeDownloadId = await downloadIdPromise;
        this.activeDownloadModelId = modelId;
        // A slot opened and the native download started: reconcile the queued
        // placeholder row to the REAL downloadId so progress events (routed by id)
        // land on it. Progress is then driven by the global onAnyProgress listener
        // in useDownloadListeners.
        useDownloadStore.getState().retryEntry(modelKey, this.activeDownloadId);
        await promise;
      } catch (error) {
        if ((error as { cancelled?: boolean })?.cancelled) {
          logger.log(`[Whisper] Download cancelled: ${modelId}`);
        } else {
          logger.error('[Whisper] Download failed:', error);
        }
        // Remove any partial file (a user cancel already deletes it natively; this
        // also covers the error case). Rethrow so the store clears its progress.
        await RNFS.unlink(destPath).catch(logIgnored('RNFS.unlink(destPath)'));
        throw error;
      } finally {
        this.activeDownloadId = null;
        this.activeDownloadModelId = null;
      }
      try {
        await this.validateModelFile(destPath);
      } catch (validationError) {
        await RNFS.unlink(destPath).catch(err => logger.error('[Whisper] Failed to delete invalid model file:', err));
        throw new Error(`Downloaded model file is invalid: ${validationError instanceof Error ? validationError.message : 'unknown error'}`);
      }
    } finally {
      // Completed STT models are listed from disk by useVoiceDownloadItems, so
      // the in-flight store entry must be dropped on success AND failure: leaving
      // it would show a stale/duplicate active row and block a re-download (add()
      // refuses when an entry already exists for this modelKey).
      useDownloadStore.getState().remove(modelKey);
    }
    logger.log(`[Whisper] Downloaded to ${destPath}`);
    return destPath;
  }
  /** List every downloaded ggml whisper model on disk (for the Download Manager). */
  async listDownloadedModels(): Promise<Array<{ modelId: string; fileName: string; sizeBytes: number; filePath: string }>> {
    return whisperModelFiles.listDownloadedModels();
  }

  async deleteModel(modelId: string): Promise<void> {
    // Only cancel the in-flight download if it belongs to THIS model. Deleting an
    // already-downloaded model must not abort an unrelated download that happens to
    // be running (previously it cancelled the single activeDownloadId regardless).
    if (this.activeDownloadId !== null && this.activeDownloadModelId === modelId) {
      await backgroundDownloadService.cancelDownload(this.activeDownloadId).catch(logIgnored('backgroundDownloadService.cancelDownload(this.activeDownloadId)'));
      this.activeDownloadId = null;
      this.activeDownloadModelId = null;
    }
    const path = this.getModelPath(modelId);
    if (await RNFS.exists(path)) await RNFS.unlink(path);
  }

  /**
   * Validate that a whisper model file exists and has a reasonable size
   * before passing it to the native layer. The native initWithModelPath
   * calls abort() on invalid files, which kills the process without
   * giving JS a chance to handle the error.
   */
  async validateModelFile(modelPath: string): Promise<void> {
    return whisperModelFiles.validateModelFile(modelPath);
  }

  async loadModel(modelPath: string): Promise<void> {
    if (this.context && this.currentModelPath !== modelPath) await this.unloadModel();
    if (this.context && this.currentModelPath === modelPath) return;
    if (this.isReleasingContext) {
      logger.log('[WhisperService] Waiting for context release to finish before loading');
      await this.contextReleasePromise;
    }

    // Validate model file before passing to native layer.
    // Native initWithModelPath calls abort() on invalid files, crashing the app.
    await this.validateModelFile(modelPath);

    logger.log(`[Whisper] Loading model: ${modelPath}`);
    try {
      this.context = await initWhisper({ filePath: modelPath });
      this.currentModelPath = modelPath;
      logger.log('[Whisper] Model loaded successfully');
    } catch (error) {
      logger.error('[Whisper] Failed to load model:', error);
      this.context = null;
      this.currentModelPath = null;
      throw error;
    }
  }

  async unloadModel(): Promise<void> {
    if (this.realtimeStarting) throw new Error('Microphone startup is still settling');
    if (!this.context) return;
    // Stop active transcription to prevent SIGSEGV on freed context
    if (this.isTranscribing || this.stopFn) {
      logger.log('[WhisperService] Stopping active transcription before unloading model');
      await this.stopTranscription();
      await this.transcriptionFullyStopped;
    }
    if (this.isReleasingContext) { logger.log('[WhisperService] Context release already in progress, skipping'); return; }
    this.isReleasingContext = true;
    this.contextReleasePromise = (async () => {
      try { await this.context!.release(); } catch (error) { logger.error('[WhisperService] Error releasing context:', error); }
      finally { this.context = null; this.currentModelPath = null; this.isReleasingContext = false; }
    })()
    await this.contextReleasePromise;
  }
  isModelLoaded(): boolean { return this.context !== null; }
  getLoadedModelPath(): string | null { return this.currentModelPath; }

  async requestPermissions(): Promise<boolean> {
    if (Platform.OS === 'android') {
      try {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
          {
            title: 'Microphone Permission',
            message: 'This app needs access to your microphone for voice input.',
            buttonPositive: 'OK',
            buttonNegative: 'Cancel',
          }
        );
        return granted === PermissionsAndroid.RESULTS.GRANTED;
      } catch (error) {
        logger.error('[Whisper] Failed to request permission:', error);
        return false;
      }
    }
    if (Platform.OS === 'ios') {
      // Use the shared audio-session owner so playback can recover after dictation.
      return audioSessionManager.ensureRecordingPermission();
    }
    return true;
  }

  async startRealtimeTranscription(
    onResult: TranscriptionCallback,
    options?: {
      language?: string;
      maxLen?: number;
    }
  ): Promise<void> {
    if (this.realtimeStarting || this.isReleasingContext) throw new NativeTaskError('microphone', 'busy', 'Microphone startup is already in progress');
    this.realtimeStarting = true;
    const epoch = ++this.realtimeEpoch;
    try {
      await this.startRealtimeOnce(onResult, epoch, options);
    } finally {
      this.realtimeStarting = false;
    }
  }

  private async startRealtimeOnce(onResult: TranscriptionCallback, epoch: number, options?: { language?: string; maxLen?: number }): Promise<void> {
    const assertCurrent = () => { if (epoch !== this.realtimeEpoch) throw new NativeTaskError('microphone', 'cancelled', 'Microphone startup cancelled'); };
    logger.log('[WhisperService] startRealtimeTranscription called');
    logger.log('[WhisperService] Context exists:', !!this.context);
    logger.log('[WhisperService] isTranscribing:', this.isTranscribing);

    if (!this.context) {
      throw new Error('No Whisper model loaded');
    }

    // Stop only the old session: do not bump the epoch here, or this new startup would cancel itself.
    if (this.isTranscribing || this.stopFn) {
      const oldStop = this.stopFn; this.stopFn = null; this.isTranscribing = false;
      if (oldStop && this.context) { try { oldStop(); } catch (e) { logger.error('[WhisperService] Error stopping previous transcription:', e); } }
      await new Promise<void>(resolve => setTimeout(resolve, 100));
    }

    logger.log('[WhisperService] Requesting permissions…');
    assertCurrent();
    const hasPermission = await this.requestPermissions();
    assertCurrent();
    logger.log('[WhisperService] Permission granted:', hasPermission);

    if (!hasPermission) {
      throw new Error('Microphone permission denied');
    }

    this.isTranscribing = true;

    // Create a promise that resolves when the native side fully finishes
    let resolveTranscriptionStopped: () => void = () => {};
    this.transcriptionFullyStopped = new Promise<void>(resolve => {
      resolveTranscriptionStopped = resolve;
    });

    // B26/B28 ROOT: realtime capture yields NO audio on device (spoke, blank input). The reliable
    // pipeline is record→file→transcribeFile (the voice-mode path, T079). So we record the SAME
    // utterance to a file alongside the realtime stream, and on the stream's FINAL event, when it
    // produced no usable transcript, we transcribe the recorded FILE and deliver THAT as the
    // authoritative result — one uniform "voice in → transcribed text out" pipeline for every mode.
    // Best-effort: if the recorder can't start (permission/hardware), realtime alone still runs.
    let recordedFile = false;
    try {
      await audioRecorderService.startRecording();
      recordedFile = true;
    } catch (recErr) {
      logger.error('[WhisperService] Fallback recorder failed to start (realtime only):', recErr);
    }

    // Resolve the authoritative transcript for the finished utterance: prefer the realtime result;
    // when it's empty (B26), transcribe the recorded file. Pure decision, one place.
    const resolveFinalText = async (realtimeText: string): Promise<string> => {
      if (epoch !== this.realtimeEpoch || !recordedFile) return realtimeText;
      if (cleanTranscription(realtimeText)) {
        audioRecorderService.cancelRecording();
        return realtimeText;
      }
      try {
        const { path } = await audioRecorderService.stopRecording();
        const fileText = await this.transcribeFile(path);
        logger.log(`[WhisperService] Realtime captured nothing — file transcript length=${fileText.length} chars`);
        return fileText;
      } catch (fileErr) {
        logger.error('[WhisperService] File-transcribe fallback failed:', fileErr);
        return realtimeText;
      }
    };

    try {
      assertCurrent();
      // Guard: context could have been released during the async permission check
      if (!this.context) {
        this.isTranscribing = false;
        if (recordedFile) audioRecorderService.cancelRecording();
        resolveTranscriptionStopped();
        throw new Error('Whisper context was released before transcription could start');
      }

      logger.log('[WhisperService] Calling transcribeRealtime…');
      // Use the transcribeRealtime API
      const { stop, subscribe } = await this.context.transcribeRealtime({
        language: options?.language || this.defaultLanguage(),
        maxLen: options?.maxLen || 0, // 0 = no limit
        realtimeAudioSec: 30, // Process in 30-second chunks
        realtimeAudioSliceSec: 3, // Slice every 3 seconds for faster intermediate results
        ...(Platform.OS === 'ios' && {
          audioSessionOnStartIos: {
            category: 'PlayAndRecord',
            options: ['AllowBluetooth', 'MixWithOthers'],
            mode: 'Default',
          },
          audioSessionOnStopIos: 'restore',
        }),
      });

      if (epoch !== this.realtimeEpoch) {
        // This is the cancelled startup's own native handle. Never install it on a newer turn.
        await stop();
        throw new Error('Microphone startup cancelled');
      }
      logger.log('[WhisperService] transcribeRealtime started successfully');
      this.stopFn = stop;
      let finalizing = false;

      subscribe((evt: RealtimeTranscribeEvent) => {
        if (epoch !== this.realtimeEpoch || finalizing) return;
        logger.log('[WhisperService] Event received:', {
          isCapturing: evt.isCapturing,
          hasData: !!evt.data,
          textLength: evt.data?.result?.length ?? 0,
        });

        const { isCapturing, data, processTime, recordingTime } = evt;

        if (isCapturing) {
          // Live partial — surface immediately for the "listening…" preview.
          onResult({
            text: data?.result || '',
            isCapturing: true,
            processTime: processTime || 0,
            recordingTime: recordingTime || 0,
          });
          return;
        }

        // FINAL: the utterance ended. Deliver the authoritative transcript — the realtime result if
        // it captured anything, else the file transcript (B26 fix). Emit it as the single final event.
        finalizing = true;
        logger.log('[WhisperService] Recording finished');
        void resolveFinalText(data?.result || '').then((finalText) => {
          if (epoch !== this.realtimeEpoch) return;
          this.isTranscribing = false;
          this.stopFn = null;
          onResult({
            text: finalText,
            isCapturing: false,
            processTime: processTime || 0,
            recordingTime: recordingTime || 0,
          });
        }).catch((error) => { logger.error('[WhisperService] Finalizing the transcript failed:', error); if (epoch === this.realtimeEpoch) { this.isTranscribing = false; this.stopFn = null; } }).finally(resolveTranscriptionStopped);
      });
    } catch (error) {
      if (epoch === this.realtimeEpoch) {
        if (recordedFile) audioRecorderService.cancelRecording();
        this.isTranscribing = false;
        this.stopFn = null;
      }
      logger.error('[WhisperService] transcribeRealtime error:', error);
      resolveTranscriptionStopped();
      throw error;
    }
  }

  async stopTranscription(): Promise<void> {
    logger.log('[WhisperService] stopTranscription called');
    // Cancels a startup still in permission or native setup, so a late grant cannot turn the mic on after Stop.
    this.realtimeEpoch++;
    try {
      // Grab and clear stopFn atomically to prevent double-stop race conditions.
      // Two concurrent callers (e.g. trailing audio timeout + clearResult) could
      // both see stopFn as non-null and call it twice, causing SIGSEGV in
      // finishRealtimeTranscribeJob on the native side.
      const fn = this.stopFn;
      this.stopFn = null;
      if (fn) {
        // Guard: only call stop if context still exists
        // Calling stop on a freed context causes SIGSEGV
        if (this.context) {
          fn();
        } else {
          logger.log('[WhisperService] Context already released, skipping stopFn call');
        }
      }
    } catch (error) {
      logger.error('[WhisperService] Error stopping transcription:', error);
    } finally {
      this.isTranscribing = false;
      // Hand the audio session back to the single owner. Realtime STT set mode='record'
      // via ensureRecordingPermission on start; whisper.rn's audioSessionOnStopIos
      // restores the NATIVE session but leaves this owner's `mode` stuck at 'record', so
      // the next TTS ensurePlayback() early-returns and playback is silent after
      // dictation. restorePlaybackAfterRecording resets mode + re-asserts playback
      // (iOS only; Android is a no-op). Best-effort — never throw into the stop path.
      audioSessionManager.restorePlaybackAfterRecording().catch(logIgnored('audioSessionManager.restorePlaybackAfterRecording()'));
    }
  }

  /** Force reset state — also calls native stop to prevent SIGSEGV from orphaned jobs. */
  forceReset(): void {
    logger.log('[WhisperService] Force resetting state');
    this.realtimeEpoch++;
    // Atomic grab-and-clear to match stopTranscription's pattern and prevent double-stop
    const fn = this.stopFn;
    this.stopFn = null;
    if (fn && this.context) {
      try { fn(); } catch (e) { logger.error('[WhisperService] Error calling stopFn during forceReset:', e); }
    }
    // Discard the parallel fallback recording (B26/B28) if one is mid-flight — a cancelled/aborted
    // realtime session must not leave the file recorder capturing (B11-class leak).
    if (this.realtimeStarting || audioRecorderService.isCurrentlyRecording()) audioRecorderService.cancelRecording();
    this.isTranscribing = false;
    this.transcriptionFullyStopped = Promise.resolve();
  }

  isCurrentlyTranscribing(): boolean { return this.isTranscribing; }

  // Transcribe a single audio file
  async transcribeFile(
    filePath: string,
    options?: {
      language?: string;
      onProgress?: (progress: number) => void;
    }
  ): Promise<string> {
    if (!this.context) {
      throw new Error('No Whisper model loaded');
    }

    const { promise } = this.context.transcribe(filePath, {
      language: options?.language || this.defaultLanguage(),
      onProgress: options?.onProgress,
    });

    const __res = await promise;
    const { result } = __res;
    return cleanTranscription(result);
  }

  /** Transcribes a file with timestamps in seconds (whisper.cpp reports 10 ms steps). `stop()` cancels. */
  transcribeSegments(filePath: string, options?: { language?: string; onProgress?: (progress: number) => void }) {
    if (!this.context) throw new Error('No Whisper model loaded');
    const { stop, promise } = this.context.transcribe(filePath, { language: options?.language || this.defaultLanguage(), onProgress: options?.onProgress });
    return {
      stop: async (): Promise<void> => { await stop(); },
      promise: promise.then((r) => {
        if (r.isAborted) throw new Error('cancelled');
        return (r.segments ?? []).map((sg) => ({ start: sg.t0 / 100, end: sg.t1 / 100, text: cleanTranscription(sg.text) })).filter((sg) => sg.text);
      }),
    };
  }
}

export const whisperService = new WhisperService();

/**
 * Opt-in offline song recognition controller. The microphone opens only after the person turns
 * recognition on and taps Listen (or explicitly starts quiet ambient listening). Audio stays in
 * bounded memory during one listening window, is matched locally, and is then dropped. Nothing is
 * uploaded or saved as audio. No verified licensed catalog means no microphone access at all.
 */
import type {
  CatalogManifest, ListenPhase, MicCapture, MicPermission, RecognitionHistoryEntry, RecognitionLimits,
  RecognitionTimerHandle, SongMatchResult, SongRecognitionDeps, SongRecognitionSnapshot, SongRecognitionStatus,
} from './types';
import { MAX_HISTORY_ENTRIES, clearSongHistory, loadSongHistory, saveSongHistory } from './history';
import { buildSongRecognitionStatus, getSongRecognitionStatus, setSongRecognitionStatus } from './status';
import { loadDefaultCatalog } from './bundledCatalog';
import { loadRecognitionPreference, saveRecognitionPreference } from './preference';
import { createDeviceMicCapture } from './deviceMic';
import { MAX_QUERY_LANDMARKS, fingerprintAudio, matchFingerprint, resampleTo16k } from './fingerprint';

export const DEFAULT_RECOGNITION_LIMITS: RecognitionLimits = {
  maxListenMs: 6000,
  minSamples: 8000,
  maxBufferSamples: 16000 * 8,
  ambientIntervalMs: 60000,
  ambientListenMs: 5000,
  ambientMaxWindowsPerHour: 30,
  matchTimeBudgetMs: 300,
  matchMaxFrames: 400,
};

const HOUR_MS = 3_600_000;
const SAMPLE_RATE = 16000;

function noMatchMessage(reason?: string): string {
  if (reason === 'too-short') return 'No match found. The clip was too short; try again and let it listen longer.';
  if (reason === 'time-limit') return 'No match found before the time limit. Try again.';
  if (reason === 'empty-catalog') return 'No match found. The installed catalog has no songs.';
  return 'No match found in the offline catalog. Try again with the song playing clearly.';
}

export class SongRecognitionController {
  private readonly mic: MicCapture;
  private readonly now: () => number;
  private readonly setTimer: (fn: () => void, ms: number) => RecognitionTimerHandle;
  private readonly clearTimer: (handle: RecognitionTimerHandle) => void;
  private readonly limits: RecognitionLimits;
  private readonly loadCatalog: () => Promise<CatalogManifest | null>;
  private readonly loadHistory: () => Promise<RecognitionHistoryEntry[]>;
  private readonly saveHistory: (entries: RecognitionHistoryEntry[]) => Promise<void>;
  private readonly clearHistoryStore: () => Promise<void>;
  private readonly loadPreference: () => Promise<boolean>;
  private readonly savePreference: (enabled: boolean) => Promise<void>;
  private readonly listeners = new Set<(snapshot: SongRecognitionSnapshot) => void>();
  private catalog: CatalogManifest | null = null;
  private status: SongRecognitionStatus = getSongRecognitionStatus();
  private enabled = false;
  private ambient = false;
  private phase: ListenPhase = 'idle';
  private message = '';
  private lastResult: SongMatchResult | null = null;
  private history: RecognitionHistoryEntry[] = [];
  private initialized: Promise<void> | null = null;
  private listeningPromise: Promise<SongRecognitionSnapshot> | null = null;
  private resolveListen: ((snapshot: SongRecognitionSnapshot) => void) | null = null;
  private listenTimer: RecognitionTimerHandle | null = null;
  private ambientTimer: RecognitionTimerHandle | null = null;
  private ambientWindows: number[] = [];
  private chunks: Float32Array[] = [];
  private sampleCount = 0;
  private capturing = false;
  private activeListenMs = DEFAULT_RECOGNITION_LIMITS.maxListenMs;
  private listeningFromAmbient = false;
  private sessionToken = 0;

  constructor(deps: SongRecognitionDeps = {}) {
    this.mic = deps.mic ?? createDeviceMicCapture();
    this.now = deps.now ?? Date.now;
    this.setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = deps.clearTimer ?? ((handle) => clearTimeout(handle));
    this.limits = { ...DEFAULT_RECOGNITION_LIMITS, ...(deps.limits ?? {}) };
    this.loadCatalog = deps.loadCatalog ?? loadDefaultCatalog;
    this.loadHistory = deps.loadHistory ?? loadSongHistory;
    this.saveHistory = deps.saveHistory ?? saveSongHistory;
    this.clearHistoryStore = deps.clearHistory ?? clearSongHistory;
    this.loadPreference = deps.loadPreference ?? loadRecognitionPreference;
    this.savePreference = deps.savePreference ?? saveRecognitionPreference;
  }

  /** Loads the verified catalog, history and opt-in choice once. Never opens the microphone. */
  init(): Promise<void> {
    if (!this.initialized) this.initialized = this.readStoredState();
    return this.initialized;
  }

  private async readStoredState(): Promise<void> {
    try {
      const [catalog, history, preference] = await Promise.all([this.loadCatalog(), this.loadHistory(), this.loadPreference()]);
      this.catalog = catalog;
      this.history = [...history];
      this.enabled = Boolean(catalog) && preference;
      this.publishStatus();
    } catch { /* stay on the honest unavailable status */ }
    this.emit();
  }

  /** Re-reads the installed catalog and saved choice after a catalog refresh. */
  async reload(): Promise<void> {
    await this.init();
    try {
      const [catalog, history, preference] = await Promise.all([this.loadCatalog(), this.loadHistory(), this.loadPreference()]);
      if (this.listeningPromise) await this.stopListening();
      this.catalog = catalog;
      this.history = [...history];
      this.enabled = Boolean(catalog) && preference;
      if (!catalog) { this.ambient = false; this.clearAmbientTimer(); }
      this.publishStatus();
      this.emit();
    } catch { /* keep the current verified state */ }
  }

  private publishStatus(): void {
    this.status = buildSongRecognitionStatus(this.catalog, this.enabled);
    setSongRecognitionStatus(this.status);
  }

  getSnapshot(): SongRecognitionSnapshot {
    return {
      status: this.status,
      enabled: this.enabled,
      ambient: this.ambient,
      phase: this.phase,
      message: this.message,
      lastResult: this.lastResult,
      history: this.history,
      listening: this.listeningPromise !== null,
    };
  }

  subscribe(listener: (snapshot: SongRecognitionSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  private emit(): void {
    if (!this.listeners.size) return;
    const snapshot = this.getSnapshot();
    for (const listener of [...this.listeners]) listener(snapshot);
  }

  private clearListenTimer(): void {
    if (this.listenTimer !== null) { this.clearTimer(this.listenTimer); this.listenTimer = null; }
  }

  private clearAmbientTimer(): void {
    if (this.ambientTimer !== null) { this.clearTimer(this.ambientTimer); this.ambientTimer = null; }
  }

  private async safeStopMic(): Promise<void> {
    try { await this.mic.stop(); } catch { /* release is best effort */ }
  }

  private resetCapture(): void {
    this.clearListenTimer();
    this.chunks = [];
    this.sampleCount = 0;
    this.capturing = false;
  }

  private settle(): void {
    const resolve = this.resolveListen;
    this.resolveListen = null;
    this.listeningPromise = null;
    this.capturing = false;
    if (resolve) resolve(this.getSnapshot());
  }

  private finishWithoutMatch(phase: ListenPhase, message: string): void {
    this.resetCapture();
    if (phase === 'permission-denied' || phase === 'error') {
      this.ambient = false;
      this.clearAmbientTimer();
    }
    this.phase = phase;
    this.message = message;
    this.lastResult = null;
    this.settle();
    this.emit();
  }

  /** Turns the opt-in on or off. Turning it on requires a verified catalog. */
  async setEnabled(enabled: boolean): Promise<boolean> {
    await this.init();
    if (enabled && !this.catalog) {
      this.phase = 'error';
      this.message = 'A licensed offline song catalog is needed before song recognition can be turned on.';
      this.emit();
      return false;
    }
    if (!enabled) {
      this.enabled = false;
      this.ambient = false;
      this.clearAmbientTimer();
      if (this.listeningPromise) await this.stopListening();
      this.phase = 'disabled';
      this.message = 'Song recognition is off.';
      this.lastResult = null;
      await this.savePreference(false).catch(() => undefined);
      this.publishStatus();
      this.emit();
      return true;
    }
    this.enabled = true;
    this.phase = 'idle';
    this.message = 'Tap Listen now with a song playing nearby.';
    await this.savePreference(true).catch(() => undefined);
    this.publishStatus();
    this.emit();
    return true;
  }

  /** Starts one bounded listening window. Never requests the microphone without an opt-in and catalog. */
  async listenOnce(): Promise<SongRecognitionSnapshot> {
    await this.init();
    if (this.listeningPromise) return this.listeningPromise;
    if (!this.catalog) {
      this.phase = 'error';
      this.message = 'A licensed offline song catalog is needed first.';
      this.emit();
      return this.getSnapshot();
    }
    if (!this.enabled) {
      this.phase = 'disabled';
      this.message = 'Turn on song recognition first.';
      this.emit();
      return this.getSnapshot();
    }
    this.listeningFromAmbient = false;
    return this.beginListening();
  }

  private beginListening(): Promise<SongRecognitionSnapshot> {
    this.clearAmbientTimer();
    this.clearListenTimer();
    const promise = new Promise<SongRecognitionSnapshot>((resolve) => { this.resolveListen = resolve; });
    this.listeningPromise = promise;
    this.phase = 'listening';
    this.message = 'Listening for a song…';
    this.lastResult = null;
    this.chunks = [];
    this.sampleCount = 0;
    this.activeListenMs = this.listeningFromAmbient ? this.limits.ambientListenMs : this.limits.maxListenMs;
    const token = ++this.sessionToken;
    this.emit();
    void this.startCapture(token);
    return promise;
  }

  private async startCapture(token: number): Promise<void> {
    let permission: MicPermission;
    try { permission = await this.mic.requestPermission(); } catch { permission = 'denied'; }
    if (token !== this.sessionToken) return;
    if (permission === 'denied') { this.finishWithoutMatch('permission-denied', 'Microphone permission was denied. Song recognition stays off.'); return; }
    if (permission !== 'granted') { this.finishWithoutMatch('error', 'The microphone is not available on this build.'); return; }
    try {
      await this.mic.start((samples, rate) => this.captureSamples(samples, rate, token));
    } catch {
      await this.safeStopMic();
      if (token === this.sessionToken) this.finishWithoutMatch('error', 'Could not start the microphone. Check that no other app is using it and try again.');
      return;
    }
    if (token !== this.sessionToken) { await this.safeStopMic(); return; }
    this.capturing = true;
    this.listenTimer = this.setTimer(() => { if (token === this.sessionToken) void this.finishListening(token); }, this.activeListenMs);
    this.emit();
  }

  private captureSamples(pcm: Float32Array, sampleRate: number, token: number): void {
    if (token !== this.sessionToken || !pcm.length) return;
    const samples = Math.round(sampleRate) === SAMPLE_RATE ? pcm : resampleTo16k(pcm, sampleRate);
    const remaining = this.limits.maxBufferSamples - this.sampleCount;
    if (remaining <= 0 || !samples.length) return;
    const kept = samples.length > remaining ? samples.subarray(0, remaining) : samples;
    this.chunks.push(new Float32Array(kept));
    this.sampleCount += kept.length;
  }

  /** Ends the capture window, drops the audio after matching, and settles the pending listen call. */
  async stopListening(): Promise<SongRecognitionSnapshot> {
    if (!this.listeningPromise && !this.capturing && this.listenTimer === null) return this.getSnapshot();
    this.sessionToken += 1;
    this.clearListenTimer();
    await this.safeStopMic();
    this.resetCapture();
    this.phase = this.enabled ? 'idle' : 'disabled';
    this.message = 'Stopped listening.';
    this.lastResult = null;
    this.settle();
    this.scheduleNextAmbient();
    this.emit();
    return this.getSnapshot();
  }

  private async finishListening(token: number): Promise<void> {
    if (token !== this.sessionToken) return;
    this.sessionToken += 1;
    this.clearListenTimer();
    await this.safeStopMic();
    const samples = this.joinSamples();
    this.resetCapture();
    await this.applyRecognition(samples);
  }

  private joinSamples(): Float32Array {
    const out = new Float32Array(this.sampleCount);
    let offset = 0;
    for (const chunk of this.chunks) { out.set(chunk, offset); offset += chunk.length; }
    return out;
  }

  private async applyRecognition(samples: Float32Array): Promise<void> {
    const catalog = this.catalog;
    if (!catalog) {
      this.finishWithoutMatch('error', 'A licensed offline song catalog is needed first.');
      return;
    }
    if (samples.length < this.limits.minSamples) {
      this.lastResult = { matched: false, catalogId: catalog.catalogId, reason: 'too-short', score: 0, confidence: 0 };
      this.phase = 'no-match';
      this.message = noMatchMessage('too-short');
    } else {
      const query = fingerprintAudio(samples, SAMPLE_RATE, { maxFrames: this.limits.matchMaxFrames, maxLandmarks: MAX_QUERY_LANDMARKS });
      const result = matchFingerprint(query, catalog, { timeBudgetMs: this.limits.matchTimeBudgetMs, now: this.now });
      this.lastResult = result;
      if (result.matched) await this.recordMatch(result, catalog);
      else { this.phase = 'no-match'; this.message = noMatchMessage(result.reason); }
    }
    this.settle();
    this.scheduleNextAmbient();
    this.emit();
  }

  private async recordMatch(result: SongMatchResult, catalog: CatalogManifest): Promise<void> {
    const matchedAt = this.now();
    const entry: RecognitionHistoryEntry = {
      id: `${result.songId ?? 'song'}:${matchedAt}`,
      songId: result.songId ?? 'song',
      title: result.title ?? 'Unknown title',
      artist: result.artist ?? 'Unknown artist',
      ...(result.album ? { album: result.album } : {}),
      catalogId: catalog.catalogId,
      catalogVersion: catalog.version,
      confidence: result.confidence,
      matchedAt,
    };
    this.history = [entry, ...this.history].slice(0, MAX_HISTORY_ENTRIES);
    try { await this.saveHistory(this.history); } catch { /* history is best effort */ }
    this.phase = 'matched';
    this.message = `Heard: ${entry.title} by ${entry.artist}.`;
  }

  /** Starts or stops quiet ambient listening. Windows are bounded and paused by a battery cap. */
  async setAmbient(on: boolean): Promise<boolean> {
    await this.init();
    if (on && (!this.enabled || !this.catalog)) {
      this.ambient = false;
      this.emit();
      return false;
    }
    if (!on) {
      this.ambient = false;
      this.clearAmbientTimer();
      if (this.listeningFromAmbient && this.listeningPromise) await this.stopListening();
      else this.emit();
      return true;
    }
    this.ambient = true;
    this.ambientWindows = [];
    this.emit();
    void this.runAmbientWindow();
    return true;
  }

  private async runAmbientWindow(): Promise<void> {
    if (!this.ambient || !this.enabled || !this.catalog || this.listeningPromise) return;
    const now = this.now();
    this.ambientWindows = this.ambientWindows.filter((at) => now - at < HOUR_MS);
    if (this.ambientWindows.length >= this.limits.ambientMaxWindowsPerHour) {
      this.ambient = false;
      this.phase = 'idle';
      this.message = 'Ambient listening paused to save battery. Listen now to check again.';
      this.emit();
      return;
    }
    this.ambientWindows.push(now);
    this.listeningFromAmbient = true;
    await this.beginListening();
  }

  private scheduleNextAmbient(): void {
    if (!this.ambient || !this.enabled || !this.catalog || this.listeningPromise) return;
    this.clearAmbientTimer();
    this.ambientTimer = this.setTimer(() => { this.ambientTimer = null; void this.runAmbientWindow(); }, this.limits.ambientIntervalMs);
  }

  /** Stops capture and ambient listening when the app goes to the background. */
  async onAppBackground(): Promise<void> {
    let changed = false;
    if (this.ambient) {
      this.ambient = false;
      this.clearAmbientTimer();
      this.message = 'Ambient listening paused in the background.';
      changed = true;
    }
    if (this.listeningPromise) { await this.stopListening(); changed = true; }
    if (changed) this.emit();
  }

  /** Stops capture and ambient listening when the screen closes. */
  leaveScreen(): Promise<void> {
    this.ambient = false;
    this.clearAmbientTimer();
    return this.onAppBackground();
  }

  async clearHistory(): Promise<void> {
    this.history = [];
    try { await this.clearHistoryStore(); } catch { /* nothing stored */ }
    this.emit();
  }
}

export const songRecognitionController = new SongRecognitionController();

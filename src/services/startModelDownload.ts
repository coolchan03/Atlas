import { modelManager } from './modelManager';
import { mmProjLocalName } from './modelManager/download';
import { useDownloadStore, isActiveStatus } from '../stores/downloadStore';
import { useAppStore } from '../stores';
import { makeModelKey } from '../utils/modelKey';
import type { ModelFile, DownloadedModel } from '../types';

/** Placeholder downloadId for a row that exists only to represent the QUEUED state
 *  before a real native download has been started (which may wait for a concurrency
 *  slot). Reconciled to the real id by download.ts's retryEntry once the start begins. */
const queuedPlaceholderId = (modelKey: string) => `queued:${modelKey}`;

export interface StartModelDownloadOpts {
  /** Screen-specific UI to run AFTER the model is registered (e.g. a success or
   *  vision-repair alert). The standard register + clear has already happened. */
  onRegistered?: (model: DownloadedModel) => void;
  /** Screen-specific error UI (e.g. an alert). The in-flight entry's 'failed' status
   *  is already set when this fires. */
  onError?: (error: Error) => void;
}

/**
 * THE single entry point to start a model download — shared by the Models screen
 * (useTextModels) and the onboarding ModelDownloadScreen so both use the IDENTICAL
 * mechanism instead of two near-duplicate handlers:
 *   duplicate-start guard → modelManager.downloadModelBackground → watchDownload →
 *   register the model (appStore) + clear the in-flight store entry.
 * Each screen owns only its presentation, via onRegistered / onError. The underlying
 * pipeline (backgroundDownloadService, downloadStore progress, mmproj sidecar) was
 * already shared; this collapses the last duplicated wrapper around it.
 */
const GB = 1024 * 1024 * 1024;
async function assertFreeSpace(bytes: number | undefined): Promise<void> {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return;
  let free = 0;
  try { free = Number((await require('react-native-fs').getFSInfo())?.freeSpace) || 0; } catch { return; }
  if (!free) return;
  const need = bytes * 1.1;
  if (free < need) {
    throw new Error(`Not enough storage: this download needs ${(need / GB).toFixed(1)} GB and ${(free / GB).toFixed(1)} GB is free. Delete a model in My models or free up space first.`);
  }
}

export async function startModelDownload(
  modelId: string,
  file: ModelFile,
  opts: StartModelDownloadOpts = {},
): Promise<void> {
  // A split model needs every part; this download would fetch only the first one, which will not load.
  // Refuse it up front with the way forward, instead of a file that fails at load time.
  if (file.shards && file.shards.length > 1) {
    opts.onError?.(new Error(`${file.name} is split into ${file.shards.length} parts. Downloading split models is not supported yet: download every part, then pick all of them together under Import.`));
    return;
  }
  const modelKey = makeModelKey(modelId, file.name);
  // Duplicate-start guard: a download already active for this logical file (rapid
  // double-tap, race after retry) is a no-op. add() also enforces this; checking
  // up-front avoids the unnecessary native call.
  const existing = useDownloadStore.getState().downloads[modelKey];
  if (existing && isActiveStatus(existing.status)) return;

  // Publish a QUEUED row to the store IMMEDIATELY, before starting the (possibly
  // slot-limited) native download. Without this, a queued download had no store entry
  // at all until a concurrency slot freed up — so the Models/onboarding screens (which
  // read the store) showed nothing, and this very guard missed a second tap while
  // queued (letting the same model enqueue twice). The store is the single source of
  // truth all screens read; download.ts reconciles this placeholder id to the real
  // native downloadId via retryEntry once the start begins.
  useDownloadStore.getState().add({
    modelKey,
    downloadId: queuedPlaceholderId(modelKey),
    modelId,
    fileName: file.name,
    quantization: file.quantization,
    modelType: 'text',
    status: 'pending',
    bytesDownloaded: 0,
    totalBytes: file.size,
    combinedTotalBytes: file.size + (file.mmProjFile?.size ?? 0),
    progress: 0,
    createdAt: Date.now(),
    ...(file.mmProjFile && {
      mmProjFileName: mmProjLocalName(file.name, file.mmProjFile.name),
      mmProjFileSize: file.mmProjFile.size,
    }),
  });

  // Until the real native start begins, the failure target is the queued placeholder row.
  let currentDownloadId: string | undefined = queuedPlaceholderId(modelKey);
  const fail = (err: Error) => {
    if (currentDownloadId) {
      useDownloadStore.getState().setStatus(currentDownloadId, 'failed', { message: err.message });
    }
    opts.onError?.(err);
  };

  try {
    // Refuse up front when the file cannot fit (plus 10% headroom) instead of
    // failing after a long download; shows as a normal failed row with the reason.
    await assertFreeSpace(file.size + (file.mmProjFile?.size ?? 0));
    // downloadModelBackground writes the row + adds the store entry synchronously
    // after start (add for new, retryEntry for an existing failed one — including the
    // queued placeholder row added above, whose id it reconciles to the real one).
    const info = await modelManager.downloadModelBackground(modelId, file);
    currentDownloadId = info.downloadId;
    modelManager.watchDownload(info.downloadId, (model: DownloadedModel) => {
      // Standard completion: register + clear the in-flight entry so the UI reads
      // "downloaded" from downloadedModels, not a lingering 100% store entry.
      useAppStore.getState().addDownloadedModel(model);
      useDownloadStore.getState().remove(modelKey);
      opts.onRegistered?.(model);
    }, fail);
  } catch (e) {
    // A start cancelled while still queued (no slot yet) rejects with `.cancelled` — it
    // is not an error, so drop the queued placeholder row and clean up quietly.
    if ((e as Error & { cancelled?: boolean })?.cancelled) {
      useDownloadStore.getState().remove(modelKey);
      return;
    }
    fail(e as Error);
  }
}

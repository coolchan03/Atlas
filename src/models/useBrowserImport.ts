/**
 * MODEL-05 · Import a file that was downloaded in the browser.
 *
 * The browser never proves success. This hook validates the picked file (format, size,
 * published checksum, HTML sign-in page, shard/companion names, free space) before it
 * registers anything, keeps existing files intact on failure, and removes the pending
 * browser row only after a validated import.
 */
import { useCallback, useRef, useState } from 'react';
import { Platform } from 'react-native';
import RNFS from 'react-native-fs';
import { isErrorWithCode, errorCodes, pick, types } from '@react-native-documents/picker';
import { modelManager } from '../services';
import { inspectGguf } from '../services/modelManager/ggufPreflight';
import { useAppStore } from '../stores';
import { importImageModelZip } from './importImageZip';
import type { DownloadSourceInfo } from './browserDownload';
import {
  checkFreeSpace,
  expectationForCompanion,
  expectationsForSource,
  fileFormat,
  validatePickedBatch,
  type ImportExpectation,
  type PickedFileFact,
} from './browserImportValidation';
import { forgetPendingBrowserImport } from './pendingBrowserImports';

export interface PickedFile {
  uri: string;
  name: string;
  size: number | null;
}

export interface BrowserImportRequest {
  source: DownloadSourceInfo;
  /** Optional companions (for example a vision projector) that can be picked with the main file. */
  companions?: DownloadSourceInfo[];
  /** A companion/dependency file to hand to the host after validation (instead of importing a model). */
  attach?: (file: PickedFile) => Promise<string | void> | string | void;
}

export type BrowserImportOutcome =
  | { status: 'cancelled' }
  | { status: 'invalid'; message: string }
  | { status: 'imported'; message: string; fileName: string }
  | { status: 'failed'; message: string };

export interface BrowserImportDeps {
  pickFiles: (allowMultiple: boolean) => Promise<PickedFile[] | null>;
  statSize: (uri: string) => Promise<number | null>;
  headText: (uri: string) => Promise<string | null>;
  sha256: (uri: string) => Promise<string | null>;
  freeSpace: () => Promise<number | null>;
  importValidated: (files: PickedFile[], source: DownloadSourceInfo, companions: DownloadSourceInfo[]) => Promise<string>;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function neededBytesFor(source: DownloadSourceInfo): number {
  if (source.shards && source.shards.length > 0) return source.shards.reduce((sum, shard) => sum + (shard.sizeBytes || 0), 0);
  return source.sizeBytes || 0;
}

/** Validation + import pipeline with injected device boundaries, so every failure branch is testable. */
export async function runBrowserImport(request: BrowserImportRequest, deps: BrowserImportDeps): Promise<BrowserImportOutcome> {
  const { source } = request;
  const companions = request.companions ?? [];
  const expectations: ImportExpectation[] = [
    ...expectationsForSource(source),
    ...companions.map((companion) => expectationForCompanion(companion, false)),
  ];
  const needsChecksum = expectations.some((item) => !!item.sha256);
  const allowMultiple = (source.shards?.length ?? 0) > 0 || companions.length > 0 || source.role === 'main';
  let picked: PickedFile[] | null;
  try {
    picked = await deps.pickFiles(allowMultiple);
  } catch (error) {
    return { status: 'failed', message: messageOf(error) };
  }
  if (!picked || picked.length === 0) return { status: 'cancelled' };

  const free = await deps.freeSpace().catch(() => null);
  if (free != null) {
    const space = checkFreeSpace(free, neededBytesFor(source));
    if (!space.ok) return { status: 'invalid', message: space.message };
  }

  const facts: PickedFileFact[] = [];
  for (const file of picked) {
    const size = file.size != null ? file.size : await deps.statSize(file.uri).catch(() => null);
    const headText = await deps.headText(file.uri).catch(() => null);
    const sha256 = needsChecksum ? await deps.sha256(file.uri).catch(() => null) : null;
    facts.push({ name: file.name, size, headText, sha256 });
  }
  const check = validatePickedBatch(facts, expectations, { requireChecksum: needsChecksum });
  if (!check.ok) return { status: 'invalid', message: check.message };

  try {
    if (request.attach) {
      const file = picked[0];
      const result = await request.attach(file);
      forgetPendingBrowserImport(source.key);
      return {
        status: 'imported',
        fileName: file.name,
        message: typeof result === 'string' && result ? result : `${file.name} checked and attached.`,
      };
    }
    const message = await deps.importValidated(picked, source, companions);
    forgetPendingBrowserImport(source.key);
    return { status: 'imported', fileName: picked[0].name, message };
  } catch (error) {
    return { status: 'failed', message: messageOf(error) };
  }
}

async function localCopyOf(uri: string): Promise<string | null> {
  try {
    const module = require('@react-native-documents/picker');
    if (typeof module.keepLocalCopy !== 'function') return null;
    const [copy] = await module.keepLocalCopy({
      destination: 'cachesDirectory',
      files: [{ uri, fileName: `atlas-check-${Date.now()}.tmp` }],
    });
    return copy && copy.status === 'success' && copy.localUri ? String(copy.localUri) : null;
  } catch { return null; }
}

async function hashFile(uri: string): Promise<string | null> {
  try { return await RNFS.hash(uri, 'sha256'); } catch {
    const local = await localCopyOf(uri);
    if (!local) return null;
    try { return await RNFS.hash(local, 'sha256'); } finally { await RNFS.unlink(local).catch(() => undefined); }
  }
}

async function readHeadText(uri: string): Promise<string | null> {
  try { return String(await RNFS.read(uri, 512, 0, 'utf8')); } catch {
    const local = await localCopyOf(uri);
    if (!local) return null;
    try { return String(await RNFS.read(local, 512, 0, 'utf8')); } finally { await RNFS.unlink(local).catch(() => undefined); }
  }
}

async function statSizeOf(uri: string): Promise<number | null> {
  try {
    const stat = await RNFS.stat(uri);
    const size = Number(stat?.size);
    return Number.isFinite(size) ? size : null;
  } catch { return null; }
}

async function freeSpaceNow(): Promise<number | null> {
  try {
    if (typeof RNFS.getFSInfo !== 'function') return null;
    const info = await RNFS.getFSInfo();
    const free = Number(info?.freeSpace);
    return Number.isFinite(free) && free > 0 ? free : null;
  } catch { return null; }
}

function pickName(file: { uri: string; name?: string | null }): string {
  const raw = file.name?.trim() || decodeURIComponent((file.uri.split('/').pop() ?? '').split('?')[0] || '') || 'file';
  return raw.split(/[\\/]/).pop() || raw;
}

async function pickFiles(allowMultiple: boolean): Promise<PickedFile[] | null> {
  try {
    const picked = await pick({ type: [types.allFiles], allowMultiSelection: allowMultiple });
    if (!picked || picked.length === 0) return null;
    return picked.map((file) => ({
      uri: file.uri,
      name: pickName(file),
      size: typeof file.size === 'number' ? file.size : null,
    }));
  } catch (error) {
    if (isErrorWithCode(error) && error.code === errorCodes.OPERATION_CANCELED) return null;
    throw error;
  }
}

async function importTextModel(
  files: PickedFile[],
  source: DownloadSourceInfo,
  { companions, onProgress }: { companions: DownloadSourceInfo[]; onProgress: (p: { fraction: number; fileName: string } | null) => void },
): Promise<string> {
  let ordered = files;
  let siblings: Array<{ uri: string; fileName: string; size: number | null }> = [];
  if (source.shards && source.shards.length > 0) {
    const byName = new Map(files.map((file) => [file.name.toLowerCase(), file]));
    const missing = source.shards.filter((shard) => !byName.has(shard.name.toLowerCase()));
    if (missing.length > 0) throw new Error(`The download is missing part(s): ${missing.map((shard) => shard.name).join(', ')}.`);
    ordered = source.shards.map((shard) => byName.get(shard.name.toLowerCase())!);
    siblings = ordered.slice(1).map((file) => ({ uri: file.uri, fileName: file.name, size: file.size }));
  }
  const main = ordered.find((file) => file.name.toLowerCase() === source.fileName.toLowerCase()) || ordered[0];
  if (!main) throw new Error('No model file was picked.');
  const companionNames = new Set(companions.map((companion) => companion.fileName.toLowerCase()));
  const mmproj = files.find((file) => file !== main && (companionNames.has(file.name.toLowerCase()) || /mmproj|projector/i.test(file.name)));
  onProgress({ fraction: 0, fileName: main.name });
  if (fileFormat(main.name) === 'litertlm') {
    const model = await modelManager.importLocalModel({
      sourceUri: main.uri, fileName: main.name, sourceSize: main.size,
      engine: 'litert', liteRTVision: false, onProgress,
    });
    useAppStore.getState().addDownloadedModel(model);
    return `${model.name} imported. File size checked.`;
  }
  const model = await modelManager.importLocalModel({
    sourceUri: main.uri, fileName: main.name, sourceSize: main.size, onProgress,
    ...(siblings.length > 0 ? { siblingShards: siblings } : {}),
    ...(mmproj ? { mmProjSourceUri: mmproj.uri, mmProjFileName: mmproj.name, mmProjSourceSize: mmproj.size } : {}),
  });
  useAppStore.getState().addDownloadedModel(model);
  // Real preflight after import: read the GGUF header. A bad file is removed again, not left registered.
  try {
    const header = await inspectGguf(model.filePath);
    if (header.tensors < 1) throw new Error('The model file has no tensors.');
    const arch = header.architecture ? `, ${header.architecture}` : '';
    return `${model.name} imported and checked (GGUF v${header.version}${arch}).`;
  } catch (error) {
    await modelManager.deleteModel(model.id).catch(() => undefined);
    useAppStore.getState().removeDownloadedModel?.(model.id);
    throw new Error(`The imported file did not pass the file check: ${messageOf(error)}`);
  }
}

async function importImageFile(
  files: PickedFile[],
  onProgress: (p: { fraction: number; fileName: string } | null) => void,
): Promise<string> {
  const file = files[0];
  if (!file) throw new Error('No file was picked.');
  if (fileFormat(file.name) === 'zip') {
    const app = useAppStore.getState();
    const model = await importImageModelZip(file.uri, file.name, {
      addDownloadedImageModel: app.addDownloadedImageModel,
      activeImageModelId: app.activeImageModelId,
      setActiveImageModelId: app.setActiveImageModelId,
      setImportProgress: (progress) => onProgress(progress),
      setAlertState: () => undefined,
    });
    if (!model) throw new Error('The ZIP package did not contain a complete image model.');
    const exists = await RNFS.exists(model.modelPath).catch(() => false);
    if (!exists) throw new Error('The imported model folder could not be found.');
    return `${model.name} imported and checked.`;
  }
  if (Platform.OS !== 'android') throw new Error('Direct image files need the Atlantis Android app. Use a ZIP package on this device.');
  const nativeImport = require('../screens/ModelsScreen/nativeImageImport') as typeof import('../screens/ModelsScreen/nativeImageImport');
  const ok = await nativeImport.importNativeImageFile(file.uri, file.name, {
    setImportProgress: (progress) => onProgress(progress),
    setAlertState: () => undefined,
  });
  if (!ok) throw new Error(`${file.name} was not imported. It may be a LoRA, a different language model, or an unsupported image architecture.`);
  return `${file.name} imported and checked.`;
}

export function useBrowserImport() {
  const [busy, setBusy] = useState<{ fileName: string; fraction: number } | null>(null);
  const busyRef = useRef(false);
  const importSource = useCallback(async (request: BrowserImportRequest): Promise<BrowserImportOutcome> => {
    if (busyRef.current) return { status: 'failed', message: 'An import is already running. Wait for it to finish.' };
    busyRef.current = true;
    const onProgress = (p: { fraction: number; fileName: string } | null) => {
      setBusy(p ? { fileName: p.fileName, fraction: Math.max(0, Math.min(1, p.fraction)) } : null);
    };
    try {
      return await runBrowserImport(request, {
        pickFiles,
        statSize: statSizeOf,
        headText: readHeadText,
        sha256: hashFile,
        freeSpace: freeSpaceNow,
        importValidated: async (files, source, companions) => {
          if (source.modelType === 'image') return importImageFile(files, onProgress);
          return importTextModel(files, source, { companions, onProgress });
        },
      });
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  }, []);
  return { importSource, busy, importing: !!busy };
}

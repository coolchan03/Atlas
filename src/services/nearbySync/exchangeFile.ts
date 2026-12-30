/**
 * Offline exchange files: two devices with no network carry their records on a drive or a memory card and merge them.
 * A file holds the same snapshot nearby sync sends and is merged by the same code, so conflicts land in the same
 * conflict screen. It is always encrypted with a passphrase. API keys, model files, recording audio, voice samples and
 * large project documents are not in it.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import RNFS from 'react-native-fs';
import { pick, saveDocuments, types, isErrorWithCode, errorCodes } from '@react-native-documents/picker';
import { portableCrypto } from '../../atlasTools/backup';
import { backupJsonPieces } from '../../atlasTools/backupJsonStream';
import { isSealedBackup, openBackup, writeBackupPieces } from '../../atlasTools/backupParts';
import { resolvePickedFileUri } from '../../utils/resolvePickedFileUri';
import { pickSavedName } from '../../utils/savePicker';
import { nearbySync } from './index';
import { validateSnapshot, type SyncSnapshot } from './merge';
import type { MergePreview } from './mergePreview';

const FORMAT = 'atlas-exchange';
const VERSION = 1;
const ID_KEY = 'atlas-exchange-device-id-v1';
const MAX_BYTES = 100 * 1024 * 1024;
export const MIN_PASSPHRASE = 12;

async function exchangeId(): Promise<string> {
  const saved = await AsyncStorage.getItem(ID_KEY);
  if (saved) return saved;
  const made = `file-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  await AsyncStorage.setItem(ID_KEY, made);
  return made;
}

function checkPassphrase(passphrase: string): void {
  if (passphrase.length < MIN_PASSPHRASE) throw new Error(`Use a passphrase of at least ${MIN_PASSPHRASE} characters.`);
}

/** Writes this device's records to a file the person chooses. Null when the save window was closed. */
export async function saveExchangeFile(passphrase: string): Promise<{ name: string; note?: string } | null> {
  checkPassphrase(passphrase);
  const crypto = portableCrypto();
  const { snapshot, deviceName, note } = await nearbySync.offlineSnapshot(await exchangeId());
  const data = JSON.parse(JSON.stringify({ format: FORMAT, version: VERSION, createdAt: new Date().toISOString(), deviceName, snapshot }));
  const fileName = `Atlantis-exchange-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.atlasexchange`;
  const path = `${RNFS.CachesDirectoryPath}/${fileName}`;
  let total = 0;
  for (const _piece of backupJsonPieces(data)) total++;
  try {
    await writeBackupPieces(backupJsonPieces(data), total, {
      password: passphrase, crypto,
      write: (piece, first) => (first ? RNFS.writeFile(path, piece, 'utf8') : RNFS.appendFile(path, piece, 'utf8')),
    });
    const name = await pickSavedName(saveDocuments({ sourceUris: [`file://${path}`], mimeType: 'application/octet-stream', fileName, copy: true }), fileName);
    return name ? { name, ...(note ? { note } : {}) } : null;
  } finally {
    await RNFS.unlink(path).catch(() => undefined);
  }
}

export interface OpenedExchange { from: string; createdAt: string; snapshot: SyncSnapshot; preview: MergePreview }

/** Lets the person choose a file, decrypts and checks it, and says what merging it would change. Changes nothing. */
export async function openExchangeFile(passphrase: string): Promise<OpenedExchange | null> {
  checkPassphrase(passphrase);
  const crypto = portableCrypto();
  let files;
  try {
    files = await pick({ mode: 'open', type: [types.allFiles], allowMultiSelection: false });
  } catch (error) {
    if (isErrorWithCode(error) && error.code === errorCodes.OPERATION_CANCELED) return null;
    throw error;
  }
  if (!files?.length) return null;
  const path = (await resolvePickedFileUri(files[0].uri, files[0].name || 'exchange.atlasexchange')).replace(/^file:\/\//, '');
  const size = Number((await RNFS.stat(path)).size);
  if (!Number.isFinite(size) || size > MAX_BYTES) throw new Error('This file is too large to be an exchange file.');
  const sealed = await RNFS.readFile(path, 'utf8');
  if (!isSealedBackup(sealed)) throw new Error('This is not an Atlantis exchange file.');
  let data: any;
  try {
    data = JSON.parse(await openBackup(sealed, passphrase, crypto));
  } catch {
    throw new Error('Could not open the file. Check the passphrase. If it is right, the file is damaged and nothing was changed.');
  }
  if (data?.format !== FORMAT) throw new Error('This is a backup or another file, not an exchange file.');
  if (data.version !== VERSION) throw new Error('This file was made by a newer version of Atlantis. Update this device first.');
  const snapshot = validateSnapshot(data.snapshot);
  if (snapshot.sourceId === await exchangeId()) throw new Error('This file was made on this device. Import it on the other one.');
  const from = typeof data.deviceName === 'string' && data.deviceName.trim() ? data.deviceName.trim().slice(0, 60) : 'Other device';
  return { from, createdAt: String(data.createdAt), snapshot, preview: await nearbySync.previewOffline(snapshot) };
}

export async function importExchange(opened: OpenedExchange): Promise<void> {
  await nearbySync.importOffline(opened.snapshot, opened.from);
}

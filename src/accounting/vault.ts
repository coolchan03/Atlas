import RNFS from 'react-native-fs';
import { NativeModules, Platform } from 'react-native';
import { localUniqueId } from '../utils/uniqueId';
import { decodeBook, type LedgerBook } from './book';
import { parseRecord } from '../utils/parseRecord';

interface DeviceCrypto { encryptChatState: (s: string) => Promise<string>; decryptChatState: (s: string) => Promise<string>; readGnuCashBook?: (uri: string) => Promise<string> }
function device(): DeviceCrypto {
  const bridge = NativeModules.AtlasDevice;
  if (Platform.OS !== 'android' || typeof bridge?.encryptChatState !== 'function' || typeof bridge?.decryptChatState !== 'function') throw new Error('Company storage requires the Android device encryption bridge.');
  return bridge;
}
export function accountingAvailable(): boolean {
  try { device(); return true; } catch { return false; }
}
const dir = () => `${RNFS.DocumentDirectoryPath}/accounting-vault`;
function path(key: string): string {
  if (!/^[a-zA-Z0-9-]{1,120}$/.test(key)) throw new Error('Invalid accounting file identifier.');
  return `${dir()}/${key}.vault`;
}
export const vaultExists = (key: string): Promise<boolean> => RNFS.exists(path(key));
export async function readVault(key: string): Promise<string | null> {
  const api = device(), file = path(key);
  if (!await RNFS.exists(file)) return null;
  const raw = await RNFS.readFile(file, 'utf8');
  if (!raw.startsWith('atlasenc:v1:')) throw new Error('Accounting data is not in the expected encrypted format.');
  const decoded = parseRecord(await api.decryptChatState(raw), 'Accounting data');
  if (decoded?.key !== key || typeof decoded.value !== 'string') throw new Error('Accounting data belongs to another record or is damaged.');
  return decoded.value;
}
export async function writeVault(key: string, value: string): Promise<void> {
  const api = device(), file = path(key);
  const cipher = await api.encryptChatState(JSON.stringify({ key, value }));
  if (!cipher.startsWith('atlasenc:v1:')) throw new Error('Could not encrypt accounting data.');
  await RNFS.mkdir(dir());
  const tmp = `${file}.${localUniqueId('tmp')}`;
  try {
    await RNFS.writeFile(tmp, cipher, 'utf8');
    if (await RNFS.readFile(tmp, 'utf8') !== cipher) throw new Error('Could not verify accounting data.');
    await RNFS.moveFile(tmp, file);
  } finally {
    if (await RNFS.exists(tmp)) await RNFS.unlink(tmp).catch(() => undefined);
  }
}
export async function removeVault(key: string): Promise<void> {
  const file = path(key);
  if (await RNFS.exists(file)) await RNFS.unlink(file);
}
export async function readPickedBook(uri: string): Promise<{ raw: string; book: LedgerBook }> {
  const api = device();
  if (!api.readGnuCashBook) throw new Error('This build does not contain the GnuCash reader.');
  const raw = await api.readGnuCashBook(uri);
  return { raw, book: decodeBook(raw) };
}

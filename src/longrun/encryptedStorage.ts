import { NativeModules, Platform } from 'react-native';
import RNFS from 'react-native-fs';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { parseRecord } from '../utils/parseRecord';

const PREFIX = 'atlasenc:v1:';
const root = () => `${RNFS.DocumentDirectoryPath}/longrun`;
const statePath = () => `${root()}/state.vault`;
type DeviceCrypto = { encryptChatState(value: string): Promise<string>; decryptChatState(value: string): Promise<string> };
function crypto(): DeviceCrypto | undefined {
  const mod = NativeModules.AtlasDevice;
  return Platform.OS === 'android' && typeof mod?.encryptChatState === 'function' && typeof mod?.decryptChatState === 'function' ? mod : undefined;
}
export const longRunEncryptionAvailable = (): boolean => !!crypto();
/** True when a saved Long Run blob carries device encryption. */
export const isSealedLongRun = (raw: string): boolean => raw.startsWith(PREFIX);
/** Explicit encryption state for stored Long Run files: device-encrypted or plaintext. */
export const longRunEncryptionState = (raw: string): 'device' | 'none' => isSealedLongRun(raw) ? 'device' : 'none';
/** Seals a Long Run value. With `required` true it refuses to write plaintext when device encryption is unavailable. */
export async function sealLongRun(context: string, value: string, required = false): Promise<string> {
  const api = crypto();
  if (!api) {
    if (required) throw new Error('Device encryption is unavailable, so sensitive data cannot be saved.');
    return value;
  }
  const encrypted = await api.encryptChatState(JSON.stringify({ context, value }));
  if (!encrypted.startsWith(PREFIX)) throw new Error('Invalid encrypted Long Run data.');
  return encrypted;
}
export async function openLongRun(context: string, raw: string, required = false): Promise<string> {
  if (!raw.startsWith(PREFIX)) {
    if (required) throw new Error('Expected encrypted Long Run data.');
    return raw;
  }
  const api = crypto();
  if (!api) throw new Error('Encrypted Long Run data cannot be opened on this device.');
  const decoded = parseRecord(await api.decryptChatState(raw), 'Long Run data');
  if (decoded?.context !== context || typeof decoded.value !== 'string') throw new Error('Long Run data is damaged or belongs to a different file.');
  return decoded.value;
}
let tail: Promise<unknown> = Promise.resolve();
let blocked = false;
let lastFailure: unknown;
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const result = tail.then(fn);
  tail = result.catch(() => undefined);
  return result;
}
async function writeState(name: string, value: string) {
  const blob = await sealLongRun(name, value, true);
  const path = statePath();
  const tmp = `${path}.tmp`;
  await RNFS.mkdir(root());
  await RNFS.writeFile(tmp, blob, 'utf8');
  if (await RNFS.readFile(tmp, 'utf8') !== blob) throw new Error('Could not verify Long Run storage.');
  await RNFS.moveFile(tmp, path);
}
/** Read-only protection check: migration is owned by hydration, not PIN changes. */
export async function readLongRunCopies(name: string): Promise<string[]> {
  return serial(async () => {
    const copies: string[] = [];
    const legacy = await AsyncStorage.getItem(name);
    if (legacy !== null) copies.push(legacy);
    if (typeof RNFS.exists === 'function' && await RNFS.exists(statePath())) {
      copies.push(await openLongRun(name, await RNFS.readFile(statePath(), 'utf8'), true));
    }
    return copies;
  });
}
export const longRunStorage = {
  getItem: (name: string): Promise<string | null> => serial(async () => {
    try {
      if (typeof RNFS.exists === 'function' && await RNFS.exists(statePath())) {
        const value = await openLongRun(name, await RNFS.readFile(statePath(), 'utf8'), true);
        JSON.parse(value);
        await AsyncStorage.removeItem(name);
        return value;
      }
      const legacy = await AsyncStorage.getItem(name);
      if (legacy !== null) {
        parseRecord(legacy, 'Saved Long Run data');
        if (crypto()) {
          await writeState(name, legacy);
          await AsyncStorage.removeItem(name);
        }
      }
      return legacy;
    } catch (error) { blocked = true; throw error; }
  }),
  setItem: (name: string, value: string): Promise<void> => serial(async () => {
    try {
      if (blocked) throw new Error('Long Run storage could not be read. Existing data has not been overwritten.');
      if (crypto()) {
        await writeState(name, value);
        await AsyncStorage.removeItem(name);
      } else {
        if (JSON.parse(value)?.state?.jobs?.some((job: { privateRun?: boolean }) => job.privateRun)) throw new Error('Private Long Runs require device encryption.');
        await AsyncStorage.setItem(name, value);
      }
      lastFailure = undefined;
    } catch (error) { lastFailure = error; }
  }),
  removeItem: (name: string): Promise<void> => serial(async () => {
    if (typeof RNFS.exists === 'function' && await RNFS.exists(statePath())) await RNFS.unlink(statePath());
    await AsyncStorage.removeItem(name);
    blocked = false;
    lastFailure = undefined;
  }),
};
export async function flushLongRunStorage(): Promise<void> {
  await tail;
  if (blocked) throw new Error('Long Run storage could not be opened.');
  if (lastFailure) throw lastFailure;
}

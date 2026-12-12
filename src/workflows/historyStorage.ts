import AsyncStorage from '@react-native-async-storage/async-storage';
import { accountingAvailable, readVault, writeVault, removeVault, vaultExists } from '../accounting/vault';
import { parseRecord } from '../utils/parseRecord';

const KEY = 'workflow-history-v1';
const UNAVAILABLE = 'Workflow history could not be opened safely. Existing data has not been overwritten.';
interface StorageDeps {
  canEncrypt: () => boolean;
  exists: () => Promise<boolean>;
  read: () => Promise<string | null>;
  write: (value: string) => Promise<void>;
  remove: () => Promise<void>;
  legacy: Pick<typeof AsyncStorage, 'getItem' | 'setItem' | 'removeItem'>;
}
function scopedHistory(raw: string): boolean {
  const parsed = parseRecord(raw, 'Saved history');
  const state = parsed?.state;
  if (!state || !Array.isArray(state.runs) || !state.rules || typeof state.rules !== 'object' || Array.isArray(state.rules)) {
    throw new Error('Invalid workflow history.');
  }
  return state.runs.some((r: { workflowId?: string; ctx?: { scope?: unknown } }) => r.workflowId === 'accountant' && !!r.ctx?.scope);
}
/** Serial migration and writes. Never remove a legacy copy until the encrypted copy has been opened and verified. */
export function createWorkflowStorage(d: StorageDeps) {
  let tail: Promise<unknown> = Promise.resolve();
  let opened = false;
  let failure: unknown;
  function serial<T>(work: () => Promise<T>): Promise<T> {
    const result = tail.then(work);
    tail = result.catch(() => undefined);
    return result;
  }
  async function verifiedWrite(value: string): Promise<void> {
    await d.write(value);
    if (await d.read() !== value) throw new Error('Encrypted workflow history could not be verified.');
  }
  async function readHistory(name: string): Promise<string | null> {
    const legacy = await d.legacy.getItem(name);
    if (legacy !== null) scopedHistory(legacy);
    if (!d.canEncrypt()) {
      if (await d.exists() || (legacy !== null && scopedHistory(legacy))) throw new Error(UNAVAILABLE);
      return legacy;
    }
    const encrypted = await d.read();
    if (encrypted !== null) {
      scopedHistory(encrypted);
      if (legacy !== null && encrypted !== legacy) throw new Error('Two different workflow histories exist. Neither copy has been replaced.');
    }
    if (legacy !== null) {
      if (encrypted === null) await verifiedWrite(legacy);
      await d.legacy.removeItem(name);
    }
    return encrypted ?? legacy;
  }
  return {
    getItem: (name: string) => serial(async () => {
      opened = false;
      try {
        const value = await readHistory(name);
        opened = true; failure = undefined;
        return value;
      } catch (error) { failure = error; throw error; }
    }),
    setItem: (name: string, value: string) => serial(async () => {
      try {
        if (!opened) throw new Error(UNAVAILABLE);
        const scoped = scopedHistory(value);
        if (d.canEncrypt()) {
          // If an earlier migration cleanup failed, getItem must resolve that before a new save.
          if (await d.legacy.getItem(name) !== null) throw new Error(UNAVAILABLE);
          await verifiedWrite(value);
        } else {
          if (scoped || await d.exists()) throw new Error('Company statement history requires device encryption.');
          await d.legacy.setItem(name, value);
        }
        failure = undefined;
      } catch (error) { failure = error; }
    }),
    removeItem: (name: string) => serial(async () => {
      try {
        if (!opened || (!d.canEncrypt() && await d.exists())) throw new Error(UNAVAILABLE);
        await d.remove();
        await d.legacy.removeItem(name);
        failure = undefined;
      } catch (error) { failure = error; }
    }),
    flush: async () => {
      await tail;
      if (failure) throw failure;
      if (!opened) throw new Error(UNAVAILABLE);
    },
  };
}
export const workflowHistoryStorage = createWorkflowStorage({
  canEncrypt: accountingAvailable,
  exists: () => vaultExists(KEY),
  read: () => readVault(KEY),
  write: value => writeVault(KEY, value),
  remove: () => removeVault(KEY),
  legacy: AsyncStorage,
});

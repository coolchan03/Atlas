import { logIgnored } from '../utils/logIgnored';
import RNFS from 'react-native-fs';
import { openLongRun, sealLongRun } from './encryptedStorage';

/** Document text of a run lives in files under one folder per run, so the settings store never holds megabytes. */
const dir = (jobId: string) => `${RNFS.DocumentDirectoryPath}/longrun/${jobId}`;

export async function writeUnitText(jobId: string, unitId: string, input: string | { text: string; privateRun?: boolean }): Promise<string> {
  const { text, privateRun } = typeof input === 'string' ? { text: input, privateRun: false } : input;
  await RNFS.mkdir(dir(jobId));
  const path = `${dir(jobId)}/${unitId}.txt`;
  await RNFS.writeFile(path, await sealLongRun(path, text, privateRun), 'utf8');
  return path;
}

export const readUnitText = async (path: string, privateRun = false): Promise<string> => openLongRun(path, await RNFS.readFile(path, 'utf8'), privateRun);

/** Removes a run's document text (when it is done or cancelled). */
export const removeRunFiles = (jobId: string): Promise<void> => RNFS.unlink(dir(jobId)).catch(() => undefined);

/** Individual part records keep checkpoints small and outside AsyncStorage's row size limit. */
export function digestCheckpoint(jobId: string, unitId: string, privateRun = false) {
  const folder = `${dir(jobId)}/checkpoint-${unitId}`;
  const path = (key: string) => `${folder}/${key}.json`;
  return {
    read: async (key: string): Promise<string | undefined> => {
      try {
        const saved = JSON.parse(await openLongRun(path(key), await RNFS.readFile(path(key), 'utf8'), privateRun));
        return saved.key === key && typeof saved.notes === 'string' && saved.notes.length <= 100000 ? saved.notes : undefined;
      } catch { return undefined; }
    },
    write: async (key: string, notes: string): Promise<void> => {
      if (notes.length > 100000) return;
      try {
        await RNFS.mkdir(folder);
        // JSON is validated when read: a process interrupted while writing simply repeats this part.
        await RNFS.writeFile(path(key), await sealLongRun(path(key), JSON.stringify({ key, notes }), privateRun), 'utf8');
      } catch (skippedError) { /* optional checkpoint; the current run can continue */ logIgnored('files.ts line 37')(skippedError); }
    },
  };
}

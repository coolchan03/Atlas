import RNFS from 'react-native-fs';

/** Document text of a run lives in files under one folder per run, so the settings store never holds megabytes. */
const dir = (jobId: string) => `${RNFS.DocumentDirectoryPath}/longrun/${jobId}`;

export async function writeUnitText(jobId: string, unitId: string, text: string): Promise<string> {
  await RNFS.mkdir(dir(jobId));
  const path = `${dir(jobId)}/${unitId}.txt`;
  await RNFS.writeFile(path, text, 'utf8');
  return path;
}

export const readUnitText = (path: string): Promise<string> => RNFS.readFile(path, 'utf8');

/** Removes a run's document text (when it is done or cancelled). */
export const removeRunFiles = (jobId: string): Promise<void> => RNFS.unlink(dir(jobId)).catch(() => undefined);

/** Individual part records keep checkpoints small and outside AsyncStorage's row size limit. */
export function digestCheckpoint(jobId: string, unitId: string) {
  const folder = `${dir(jobId)}/checkpoint-${unitId}`;
  const path = (key: string) => `${folder}/${key}.json`;
  return {
    read: async (key: string): Promise<string | undefined> => {
      try {
        const saved = JSON.parse(await RNFS.readFile(path(key), 'utf8'));
        return saved.key === key && typeof saved.notes === 'string' && saved.notes.length <= 100000 ? saved.notes : undefined;
      } catch { return undefined; }
    },
    write: async (key: string, notes: string): Promise<void> => {
      if (notes.length > 100000) return;
      try {
        await RNFS.mkdir(folder);
        // JSON is validated when read: a process interrupted while writing simply repeats this part.
        await RNFS.writeFile(path(key), JSON.stringify({ key, notes }), 'utf8');
      } catch { /* optional checkpoint; the current run can continue */ }
    },
  };
}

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

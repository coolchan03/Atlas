/** Lets the person choose a small text file and reads it. Null when the picker is closed. */
import RNFS from 'react-native-fs';
import { pick, types } from '@react-native-documents/picker';
import { resolvePickedFileUri } from './resolvePickedFileUri';

const MAX_BYTES = 2 * 1024 * 1024;

export async function pickTextFile(maxBytes = MAX_BYTES): Promise<{ name: string; text: string } | null> {
  let picked;
  try { picked = await pick({ mode: 'open', type: [types.allFiles] }); } catch { return null; }
  const file = picked?.[0];
  if (!file) return null;
  const name = file.name || 'file.txt';
  const local = (await resolvePickedFileUri(file.uri, name)).replace(/^file:\/\//, '');
  if (Number((await RNFS.stat(local)).size) > maxBytes) throw new Error(`That file is over ${Math.round(maxBytes / 1024 / 1024)} MB. Split it and add it in parts.`);
  return { name, text: await RNFS.readFile(local, 'utf8') };
}

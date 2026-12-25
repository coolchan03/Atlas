/**
 * Atomic copy save for edited document copies (audit C09, H16). The finished copy is first written to a hidden
 * part file beside the target, then moved into place in one step. If anything fails, the part file is removed and
 * no half-written edited copy is left behind. The original is never touched.
 */
import RNFS from 'react-native-fs';

let partCounter = 0;

/** Copies `from` to `to` through a temporary part file so an interrupted write cannot leave a broken copy. */
export async function atomicCopyFile(from: string, to: string): Promise<void> {
  partCounter += 1;
  const part = `${to}.part-${Date.now()}-${partCounter}`;
  try {
    await RNFS.copyFile(from, part);
    await RNFS.moveFile(part, to);
  } catch (error) {
    await RNFS.unlink(part).catch(() => undefined);
    throw error;
  }
}

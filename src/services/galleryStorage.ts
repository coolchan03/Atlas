/**
 * The one place a gallery picture is deleted or found to be gone. An entry leaves the list only when its file is known
 * to be gone, so a failed delete stays visible and a deleted picture does not come back at the next disk refresh.
 */
import RNFS from 'react-native-fs';
import type { GeneratedImage } from '../types';
import { resolveDocumentPath } from '../utils/resolveDocumentPath';
import { logIgnored } from '../utils/logIgnored';
import { onnxImageGeneratorService } from './index';

const fileGone = async (path: string): Promise<boolean> => {
  try { return !(await RNFS.exists(resolveDocumentPath(path))); } catch { return false; }
};

/** True when the file is gone afterwards: removed by the image engine, removed here, or already missing. */
export async function deleteGalleryFile(image: Pick<GeneratedImage, 'id' | 'imagePath'>): Promise<boolean> {
  try {
    if (await onnxImageGeneratorService.deleteGeneratedImage(image.id)) return true;
  } catch (e) {
    if ((e as { code?: string })?.code === 'NOT_FOUND' && (!image.imagePath || await fileGone(image.imagePath))) return true;
    logIgnored('galleryStorage.ts engine delete')(e);
  }
  // Engines that keep no list of their own (web, Windows, iOS) leave the file for us.
  if (!image.imagePath) return false;
  try {
    const path = resolveDocumentPath(image.imagePath);
    if (await RNFS.exists(path)) await RNFS.unlink(path);
  } catch (e) { logIgnored('galleryStorage.ts unlink')(e); }
  return fileGone(image.imagePath);
}

/** Ids of saved pictures whose file is no longer there. */
export async function missingImageIds(images: GeneratedImage[]): Promise<string[]> {
  const gone = await Promise.all(images.map(async (img) => (img.imagePath && await fileGone(img.imagePath) ? img.id : null)));
  return gone.filter((id): id is string => id !== null);
}

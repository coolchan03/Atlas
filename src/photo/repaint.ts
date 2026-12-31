/**
 * The photo editor's two jobs outside the drawing page: asking the image model to repaint the selected part, and keeping
 * the finished picture in the gallery. Which devices and models can repaint is decided here, once.
 */
import RNFS from 'react-native-fs';
import { Platform } from 'react-native';
import { buildCapabilities } from '../services/buildCapabilities';
import { currentTarget } from '../platform/featureSupport';
import { imageGenerationService } from '../services/imageGenerationService';
import { isInFlight } from '../services/imageGenerationTypes';
import { deleteGalleryFile } from '../services/galleryStorage';
import { useAppStore } from '../stores/appStore';
import { getImageTuning } from '../utils/nativeImageTuning';
import { resolveImageModelDir } from '../utils/imageModelIntegrity';
import { resolveDocumentPath } from '../utils/resolveDocumentPath';
import { logIgnored } from '../utils/logIgnored';
import type { GeneratedImage, ONNXImageModel } from '../types';
import { editRefusal } from './editRules';

/** absent: this version of Atlantis cannot repaint at all, so the editor leaves the section out. */
export type RepaintSupport =
  | { kind: 'absent' }
  | { kind: 'no-model' }
  | { kind: 'blocked'; reason: string }
  | { kind: 'ready'; side: number; modelName: string };

/** Web has no image models and iOS's engine takes no starting picture; Android and Windows can repaint. */
export function repaintOffered(): boolean {
  const target = currentTarget();
  if (target !== 'android' && target !== 'windows') return false;
  return Platform.OS !== 'ios' && buildCapabilities().features.some((f) => f.id === 'imageGeneration' && f.available);
}

async function downloadedModelSide(model: ONNXImageModel): Promise<number | null> {
  const dir = await resolveImageModelDir(model.modelPath, model.backend === 'qnn' ? 'qnn' : 'mnn');
  if (!dir) return null;
  const has = async (name: string) => RNFS.exists(`${dir}/${name}`).catch(() => false);
  if (!(await has('vae_encoder.mnn')) && !(await has('vae_encoder.bin'))) return null;
  return (await has('clip_2.mnn')) ? 1024 : 512; // the larger SDXL layout has a second text encoder
}

export async function repaintSupport(): Promise<RepaintSupport> {
  if (!repaintOffered()) return { kind: 'absent' };
  const { activeImageModelId, downloadedImageModels, settings } = useAppStore.getState();
  const model = downloadedImageModels.find((m) => m.id === activeImageModelId);
  if (!model) return { kind: 'no-model' };
  if (model.backend === 'sdcpp') return { kind: 'ready', side: getImageTuning(model, settings).width, modelName: model.name };
  const side = await downloadedModelSide(model);
  if (side === null) return { kind: 'blocked', reason: `${model.name} has no picture encoder, so it can only make new pictures. Choose another image model to repaint.` };
  return { kind: 'ready', side, modelName: model.name };
}

const bytes = (dataUrl: string): string => dataUrl.slice(dataUrl.indexOf(',') + 1);
const drop = (path: string): Promise<void> => RNFS.unlink(path).catch(logIgnored('repaint temp file'));

export interface RepaintRequest { image: string; mask: string; prompt: string; strength: number; side: number }

/** The repainted square as a data URL, or null when the person cancelled. */
export async function repaintSelection(request: RepaintRequest): Promise<string | null> {
  const refused = editRefusal(request.prompt);
  if (refused) throw new Error(refused);
  if (isInFlight(imageGenerationService.getState().phase)) throw new Error('A picture is already being made. Try again when it finishes.');
  const base = `${RNFS.CachesDirectoryPath}/photo-repaint-${Date.now()}`;
  const initImage = `${base}-picture.png`;
  const maskImage = `${base}-mask.png`;
  try {
    await RNFS.writeFile(initImage, bytes(request.image), 'base64');
    await RNFS.writeFile(maskImage, bytes(request.mask), 'base64');
    const result = await imageGenerationService.generateImage({ prompt: request.prompt, edit: { initImage, maskImage, strength: request.strength, side: request.side } });
    if (!result) {
      const { error } = imageGenerationService.getState();
      if (error) throw new Error(error);
      return null;
    }
    const painted = await RNFS.readFile(resolveDocumentPath(result.imagePath), 'base64');
    await deleteGalleryFile(result);
    return `data:image/png;base64,${painted}`;
  } finally {
    await drop(initImage);
    await drop(maskImage);
  }
}

/** Keeps an edited picture as its own gallery entry; the original is never overwritten. */
export async function saveEditedPicture(dataUrl: string, about: { width: number; height: number; note: string }): Promise<GeneratedImage> {
  const dir = `${RNFS.DocumentDirectoryPath}/generated_images`;
  await RNFS.mkdir(dir);
  const id = `edit-${Date.now()}`;
  const imagePath = `${dir}/${id}.png`;
  await RNFS.writeFile(imagePath, bytes(dataUrl), 'base64');
  const image: GeneratedImage = {
    id, imagePath, prompt: about.note || 'Edited picture', width: about.width, height: about.height,
    steps: 0, seed: 0, modelId: 'photo-editor', createdAt: Date.now().toString(),
  };
  useAppStore.getState().addGeneratedImage(image);
  return image;
}

/** A picture file or content address as a data URL the drawing page can load. */
export async function pictureAsDataUrl(uri: string): Promise<string> {
  if (uri.startsWith('data:')) return uri;
  const path = uri.startsWith('file://') ? uri.slice('file://'.length) : uri;
  const data = await RNFS.readFile(path.startsWith('content:') ? path : resolveDocumentPath(path), 'base64');
  const kind = /\.jpe?g$/i.test(path) ? 'jpeg' : /\.webp$/i.test(path) ? 'webp' : 'png';
  return `data:image/${kind};base64,${data}`;
}

/**
 * A request that needs vision (a picture in the chat, a scanned PDF page, a check image, a camera frame) while the model's picture
 * (vision/mmproj) file is switched off, archived or detached: the file comes back on and the model is unloaded and loaded again with it,
 * after telling the person why. The same code runs on Android and on Windows, where the engine is restarted with the vision file.
 *
 * A model with no picture file at all cannot look at pictures, so the words in each picture are read with the device's text reader
 * instead (ML Kit on Android, the reader built into Windows on a PC), when there is one.
 */
import type { DownloadedModel, Message, MediaAttachment } from '../types';
import { useAppStore } from '../stores/appStore';
import { visionComeback } from './modelManager/attachments';
import { readPictureText } from './textReader';
import { piecesToText } from '../accounting/bankStatements/ocrLayout';
import { showToast } from '../utils/toast';
import logger from '../utils/logger';

export const VISION_RELOAD_NOTE = 'This needs vision, so the model will be unloaded and loaded again with its vision file. It takes a moment.';
export const NO_VISION_TEXT_NOTE = 'This model has no vision file, so it cannot look at pictures. I read the text in the picture instead.';

type Notify = (message: string) => void;

/** True when this model's vision file was set aside (switched off, archived or detached) and can come back on for a picture. */
export function visionCanComeBack(model: DownloadedModel | null | undefined): boolean {
  return model?.engine === 'llama' && visionComeback(model) !== null;
}

function loadedTextModel(): DownloadedModel | undefined {
  const { loadedTextModelId, downloadedModels } = useAppStore.getState();
  return loadedTextModelId ? downloadedModels.find(m => m.id === loadedTextModelId) : undefined;
}

/**
 * Turns the loaded model's vision file back on, then unloads the model and loads it again so the vision file starts.
 * Returns whether the model can take pictures afterwards, with a reason when it cannot.
 */
export async function reloadWithVision(modelId: string): Promise<{ ok: boolean; message?: string }> {
  const { modelManager } = require('./modelManager') as typeof import('./modelManager');
  const { activeModelService } = require('./activeModelService') as typeof import('./activeModelService');
  const { llmService } = require('./llm') as typeof import('./llm');
  const back = await modelManager.bringVisionBack(modelId);
  if (!back.ok) return { ok: false, message: back.reason };
  try {
    await activeModelService.unloadTextModel(true);
    await activeModelService.loadTextModel(modelId, undefined, { preserveSelection: true });
  } catch (e) {
    logger.warn('[Vision] reload with the vision file failed:', e);
    return { ok: false, message: `The model could not be loaded again with its vision file: ${e instanceof Error ? e.message : String(e)}` };
  }
  return llmService.supportsVision()
    ? { ok: true }
    : { ok: false, message: 'The model loaded again, but its vision file did not start. The device may be short of memory.' };
}

/** Before a request with pictures: vision is ready, or comes back after telling the person. False when this model cannot take pictures. */
export async function ensureVisionForPictures(notify: Notify = showToast): Promise<boolean> {
  const { llmService } = require('./llm') as typeof import('./llm');
  if (llmService.supportsVision()) return true;
  const model = loadedTextModel();
  if (!model || !visionCanComeBack(model)) return false;
  notify(VISION_RELOAD_NOTE);
  const result = await reloadWithVision(model.id);
  if (!result.ok && result.message) notify(result.message);
  return result.ok;
}

async function pictureAsText(a: MediaAttachment): Promise<string | undefined> {
  try {
    const pieces = await readPictureText(a.uri);
    if (pieces === undefined) return undefined;
    const text = piecesToText(pieces).trim();
    const name = a.fileName ? ` "${a.fileName}"` : '';
    return text ? `[Text read from the picture${name}]\n${text}` : `[The picture${name} has no readable text]`;
  } catch (e) {
    logger.warn('[Vision] the text reader could not read a picture:', e);
    return undefined;
  }
}

/**
 * For a model with no vision file: each picture is swapped for the text read from it. Returns undefined when nothing changed (no pictures,
 * or no text reader on this device), so the request goes on as it was.
 */
export async function picturesAsText(messages: Message[], notify: Notify = showToast): Promise<Message[] | undefined> {
  if (!messages.some(m => m.attachments?.some(a => a.type === 'image'))) return undefined;
  let changed = false;
  const out: Message[] = [];
  for (const m of messages) {
    const pictures = (m.attachments ?? []).filter(a => a.type === 'image');
    const texts = (await Promise.all(pictures.map(pictureAsText))).filter((t): t is string => t !== undefined);
    if (!texts.length) { out.push(m); continue; }
    changed = true;
    out.push({ ...m, content: [m.content, ...texts].filter(Boolean).join('\n\n'), attachments: (m.attachments ?? []).filter(a => a.type !== 'image') });
  }
  if (changed) notify(NO_VISION_TEXT_NOTE);
  return changed ? out : undefined;
}

/**
 * The hook the engine calls before a request with pictures when the model cannot take them. Vision comes back when it can; otherwise,
 * unless the caller needs vision itself, the pictures are read as text. Returns the messages to send, or undefined to send them as they are.
 */
export async function preparePictures(messages: Message[], requireVision: boolean): Promise<Message[] | undefined> {
  if (await ensureVisionForPictures()) return undefined;
  return requireVision ? undefined : picturesAsText(messages);
}

/** The Android side of the Look up screen, and which model a lookup chat should use. */
import { NativeModules } from 'react-native';
import { useAppStore } from '../stores';
import { visionChoices } from '../translator/translateService';
import type { Box, PendingImage, Size } from './lookupBox';
import type { TextLine } from './lookupText';

export interface LookupNative {
  size: (uri: string) => Promise<Size>;
  crop: (uri: string, box: Box) => Promise<PendingImage>;
  readText: (uri: string) => Promise<Size & { lines: TextLine[] }>;
}

export const lookupNative = (): LookupNative | undefined => NativeModules.AtlasImageCrop;

/** A model that can see pictures, the selected one first; failing that, the selected model, so the chat can say what is missing. */
export function pictureModel(): string | undefined {
  const st = useAppStore.getState();
  const choices = visionChoices();
  if (choices.selectedCanSee && st.activeModelId) return st.activeModelId;
  return choices.others[0]?.id ?? st.activeModelId ?? st.downloadedModels[0]?.id;
}

/** The model for a text search: the selected model, or the first downloaded one. */
export function textModel(): string | undefined {
  const st = useAppStore.getState();
  return st.activeModelId ?? st.downloadedModels[0]?.id;
}

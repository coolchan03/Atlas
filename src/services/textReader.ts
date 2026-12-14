/**
 * Reading the words in a picture on this device, offline: ML Kit on Android (AtlasImageCrop) and the reader built into
 * Windows on a PC (AtlasTextReader, see web/src/native/textReader.ts). Both answer with pieces of text and their boxes
 * as fractions of the picture. Absent when the device has neither.
 */
import { NativeModules } from 'react-native';
import type { OcrPiece } from '../accounting/bankStatements/ocrLayout';

interface Reader { readText: (uri: string) => Promise<{ width: number; height: number; lines: OcrPiece[] }> }

export function textReader(): Reader | undefined {
  const m = NativeModules.AtlasTextReader ?? NativeModules.AtlasImageCrop;
  return m && typeof m.readText === 'function' ? (m as Reader) : undefined;
}

export const toUri = (path: string): string => (/^[a-z]+:\/\//i.test(path) ? path : `file://${path}`);

/** The pieces of text in the picture at this path, or undefined when the device has no text reader. */
export async function readPictureText(path: string): Promise<OcrPiece[] | undefined> {
  const reader = textReader();
  if (!reader) return undefined;
  const found = await reader.readText(toUri(path));
  return Array.isArray(found?.lines) ? found.lines : [];
}

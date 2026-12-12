import type { AudioChunk } from './audio';
import type { VoiceRefChunk } from './voiceReferences';
import type { DocFileChunk, DocManifest, DocTextBatch } from './projectDocs';

/** A piece of recording audio (not a full sync message), or null. */
export const audioChunk = (payload: string): (AudioChunk & { sourceId: string }) | null => {
  if (!payload.startsWith('{"kind":"audio"')) return null;
  try { return JSON.parse(payload); } catch { return null; }
};
/** A cloned-voice sample (not a full sync message), or null. */
export const voiceRefChunk = (payload: string): (VoiceRefChunk & { sourceId: string }) | null => {
  if (!payload.startsWith('{"kind":"voiceref"')) return null;
  try { return JSON.parse(payload); } catch { return null; }
};
/** A project document's text batch or file piece (not a full sync message), or null. */
export const docPiece = (payload: string): ((DocTextBatch | DocFileChunk | DocManifest) & { sourceId: string }) | null => {
  if (!payload.startsWith('{"kind":"doc')) return null;
  try { const v = JSON.parse(payload); return ['doctext', 'docfile', 'docmanifest'].includes(v?.kind) ? v : null; } catch { return null; }
};

import RNFS from 'react-native-fs';
import { fromBase64 } from '../../learning/zipDirectory';
import type { LlamaDownloadedModel } from '../../types';
import type { AttachmentKind } from './attachments';

const LIMIT = 128 * 1024;
export interface GgufHeader {
  version: number;
  tensors: number;
  metadata: number;
  architecture?: string;
  modelType?: string;
  metadataComplete: boolean;
}

class PrefixEnded extends Error {}
function assertHeader(bytes: Uint8Array, fileSize: number): void {
  if (!Number.isSafeInteger(fileSize) || fileSize <= 24 || bytes.length < 24 ||
      bytes[0] !== 71 || bytes[1] !== 71 || bytes[2] !== 85 || bytes[3] !== 70) {
    throw new Error('Not a readable GGUF file, or the file is incomplete.');
  }
}
/** Bounded GGUF v2/v3 little-endian metadata parser. Never reads tensor weights. */
export function parseGgufPrefix(bytes: Uint8Array, fileSize: number): GgufHeader {
  assertHeader(bytes, fileSize);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 4;
  const take = (n: number): number => {
    if (!Number.isSafeInteger(n) || n < 0 || at + n > fileSize) throw new Error('GGUF metadata is truncated or invalid.');
    if (at + n > bytes.length) throw new PrefixEnded();
    const start = at;
    at += n;
    return start;
  };
  const u32 = () => view.getUint32(take(4), true);
  const u64 = () => {
    const lo = u32(), hi = u32();
    const value = lo + hi * 4294967296;
    if (!Number.isSafeInteger(value)) throw new Error('GGUF metadata exceeds the supported size.');
    return value;
  };
  const string = (read: boolean): string => {
    const length = u64(), start = take(length);
    if (!read || length > 2048) return '';
    let out = '';
    for (let i = start; i < start + length; i++) out += String.fromCharCode(bytes[i]);
    return out;
  };
  const widths: Record<number, number> = { 0: 1, 1: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 1, 10: 8, 11: 8, 12: 8 };
  const skip = (type: number): void => {
    if (type === 8) { string(false); return; }
    if (type === 9) {
      const item = u32(), count = u64();
      if (widths[item]) { take(count * widths[item]); return; }
      if (item !== 8 || count > 2_000_000) throw new Error('Unsupported or invalid GGUF metadata array.');
      for (let i = 0; i < count; i++) string(false);
      return;
    }
    if (!widths[type]) throw new Error('Unknown GGUF metadata type.');
    take(widths[type]);
  };
  const version = u32(), tensors = u64(), metadata = u64();
  if (version !== 2 && version !== 3) throw new Error(`Unsupported GGUF version ${version}; expected v2 or v3.`);
  if (tensors < 1 || tensors > 10_000_000 || metadata > 1_000_000 || tensors * 24 + metadata * 12 + 24 >= fileSize) {
    throw new Error('GGUF header declares impossible tensor or metadata counts.');
  }
  const result: GgufHeader = { version, tensors, metadata, metadataComplete: false };
  try {
    for (let i = 0; i < metadata; i++) {
      const key = string(true), type = u32();
      if (type === 8 && (key === 'general.architecture' || key === 'general.type')) {
        const value = string(true).toLowerCase();
        if (key === 'general.architecture') result.architecture = value;
        else result.modelType = value;
      } else skip(type);
    }
    result.metadataComplete = true;
  } catch (e) {
    if (!(e instanceof PrefixEnded)) throw e;
  }
  return result;
}

export async function inspectGguf(path: string): Promise<GgufHeader> {
  const size = Number((await RNFS.stat(path)).size);
  if (!Number.isSafeInteger(size) || size <= 24) throw new Error('The GGUF file is empty or incomplete.');
  const count = Math.min(size, LIMIT);
  const encoded = await RNFS.read(path, count, 0, 'base64');
  if (typeof encoded !== 'string') throw new Error('Could not read the GGUF file header.');
  const bytes = fromBase64(encoded);
  if (bytes.length !== count) throw new Error('Could not read the complete GGUF header prefix.');
  return parseGgufPrefix(bytes, size);
}

export function assertGgufRole(info: GgufHeader, role: 'base' | AttachmentKind): void {
  const projector = info.architecture === 'clip' || info.architecture === 'mmproj';
  if (info.modelType === 'adapter') throw new Error('This is an adapter, not a standalone model or projector.');
  if (role === 'vision' && info.architecture && !projector) throw new Error('This GGUF contains model weights, not a supported picture projector.');
  if (role !== 'vision' && projector) throw new Error('This is a picture projector, not language-model weights.');
}

export async function validateGgufFile(path: string, role: 'base' | AttachmentKind): Promise<GgufHeader> {
  const info = await inspectGguf(path);
  assertGgufRole(info, role);
  return info;
}

export async function checkModelCompatibility(model: LlamaDownloadedModel): Promise<string> {
  const lines: string[] = [];
  const base = await validateGgufFile(model.filePath, 'base');
  lines.push(`Base: GGUF v${base.version}, ${base.architecture || 'architecture not found in metadata prefix'}, ${base.tensors} tensors.`);
  for (const kind of ['vision', 'draft'] as const) {
    const path = kind === 'vision' ? model.mmProjPath : model.draftPath;
    if (!path) continue;
    try {
      const info = await validateGgufFile(path, kind);
      lines.push(`${kind === 'vision' ? 'Picture file' : 'MTP file'}: GGUF v${info.version}, ${info.architecture || 'unknown architecture'}; header checks passed.`);
      if (kind === 'draft' && base.architecture && info.architecture && base.architecture !== info.architecture) {
        lines.push('The draft has a different architecture. Check the publisher’s tokenizer and draft compatibility instructions.');
      }
    } catch (e) { lines.push(`${kind}: ${(e as Error).message}`); }
  }
  lines.push('Header checks cannot establish matching projector dimensions, tokenizer identity, tensor integrity or accelerator support. Native load and device tests are still required.');
  return lines.join('\n');
}

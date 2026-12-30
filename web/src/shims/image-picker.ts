import { pickFiles } from '../host/files';
import { fs } from '../host/fs';

export interface Asset { uri?: string; fileName?: string; type?: string; fileSize?: number; width?: number; height?: number; base64?: string; duration?: number }
export interface ImagePickerResponse { didCancel?: boolean; errorCode?: string; errorMessage?: string; assets?: Asset[] }
interface Opts { mediaType?: 'photo' | 'video' | 'mixed'; quality?: number; maxWidth?: number; maxHeight?: number; selectionLimit?: number; includeBase64?: boolean; cameraType?: 'back' | 'front' }

/** Bytes to base64 in chunks: spreading a whole photo into one call overflows the stack on most phones. */
export function bytesToBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

async function dims(url: string): Promise<{ width: number; height: number }> {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => res({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => res({ width: 0, height: 0 });
    img.src = url;
  });
}

/** A smaller copy when the picture is bigger than asked for; null keeps the original. */
async function shrink(file: Blob, from: { width: number; height: number }, max: { width: number; height: number }): Promise<Blob | null> {
  const scale = Math.min(max.width / from.width, max.height / from.height);
  if (scale >= 1 || typeof OffscreenCanvas === 'undefined') return null;
  const canvas = new OffscreenCanvas(Math.round(from.width * scale), Math.round(from.height * scale));
  canvas.getContext('2d')!.drawImage(await createImageBitmap(file), 0, 0, canvas.width, canvas.height);
  return canvas.convertToBlob({ type: 'image/png' });
}

async function run(opts: Opts, capture?: 'environment' | 'user'): Promise<ImagePickerResponse> {
  try {
    const accept = opts.mediaType === 'video' ? ['video/*'] : opts.mediaType === 'mixed' ? ['image/*', 'video/*'] : ['image/*'];
    const picked = await pickFiles({ accept, multiple: (opts.selectionLimit ?? 1) !== 1, capture });
    const assets: Asset[] = [];
    for (const p of picked) {
      const file = await fs().getFile(p.path);
      const url = URL.createObjectURL(file);
      const d = p.type?.startsWith('image/') ? await dims(url) : { width: 0, height: 0 };
      URL.revokeObjectURL(url);
      let base64: string | undefined;
      let type = p.type ?? undefined;
      if (opts.includeBase64) {
        const small = d.width && opts.maxWidth ? await shrink(file, d, { width: opts.maxWidth, height: opts.maxHeight ?? opts.maxWidth }) : null;
        if (small) type = small.type;
        base64 = bytesToBase64(new Uint8Array(await (small ?? file).arrayBuffer()));
      }
      assets.push({ uri: p.uri, fileName: p.name, type, fileSize: p.size, ...d, base64 });
    }
    return { assets };
  } catch (e: any) {
    if (e?.code === 'OPERATION_CANCELED') return { didCancel: true };
    return { errorCode: 'others', errorMessage: String(e?.message ?? e) };
  }
}
export const launchImageLibrary = (opts: Opts = {}) => run(opts);
export const launchCamera = (opts: Opts = {}) => run(opts, opts.cameraType === 'front' ? 'user' : 'environment');

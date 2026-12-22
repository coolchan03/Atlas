import { blobUrlFor } from '../host/files';
import { norm } from '../host/fs';
// Opens a document in a new browser tab (PDFs and images render natively; the rest download). In the Windows app it opens
// the real file in its own Windows app: the shell blocks window.open for atlas-file addresses.
export async function viewDocument(opts: { uri: string; mimeType?: string; headerTitle?: string }) {
  const p = norm(opts.uri);
  const host = (globalThis as any).atlasHost;
  if (typeof host?.ext === 'function') {
    await host.ext('file:open', { path: p });
    return;
  }
  const url = await blobUrlFor(p);
  window.open(url, '_blank', 'noopener');
}
export const errorCodes = { OPERATION_CANCELED: 'OPERATION_CANCELED' };

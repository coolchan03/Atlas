/**
 * Opens a written file in the safe preview: beside the chat on a tablet or unfolded foldable, or full screen on a phone.
 * Plain files keep scripts off. A generated site may turn inline scripts on. Both may load network resources.
 */
import type { PreviewLanguage } from '../services/sandbox/previewDocument';

const fileName = (path: string): string => path.split(/[\\/]/).filter(Boolean).pop() ?? path;

export interface SafePreviewRequest {
  path: string;
  language: PreviewLanguage;
  code: string;
  title?: string;
  allowScripts?: boolean;
}

export function openSafePreview(request: SafePreviewRequest): 'beside' | 'fullScreen' | 'none' {
  const { openBeside } = require('../tablet/workspaceStore') as typeof import('../tablet/workspaceStore');
  const label = request.title?.trim() || fileName(request.path);
  return openBeside('CodePreview', { language: request.language, code: request.code, title: label, ...(request.allowScripts ? { allowScripts: true } : {}) }, label);
}

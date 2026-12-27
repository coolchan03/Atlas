/**
 * Opens a written file in the safe preview: beside the chat on a tablet or unfolded foldable, or full screen on a phone.
 * Scripts are always off and the page has no network, even for plain HTML, CSS, SVG, Markdown or text.
 */
import type { PreviewLanguage } from '../services/sandbox/previewDocument';

const fileName = (path: string): string => path.split(/[\\/]/).filter(Boolean).pop() ?? path;

export function openSafePreview(path: string, language: PreviewLanguage, code: string): 'beside' | 'fullScreen' | 'none' {
  const { openBeside } = require('../tablet/workspaceStore') as typeof import('../tablet/workspaceStore');
  const title = fileName(path);
  return openBeside('CodePreview', { language, code, title }, title);
}

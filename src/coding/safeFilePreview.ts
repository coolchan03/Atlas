/**
 * Which written files can open in the safe preview: HTML, CSS, SVG, Markdown, JSON and text or code files.
 * Images and other binary files are left out. HTML wins when a coding run made more than one safe file.
 */
import type { PreviewLanguage } from '../services/sandbox/previewDocument';

export interface PreviewableFile { path: string; content: string }
export interface SafePreviewChoice { file: PreviewableFile; language: PreviewLanguage }

const KIND_BY_EXTENSION: Record<string, PreviewLanguage> = {
  html: 'html', htm: 'html',
  css: 'css',
  svg: 'svg',
  md: 'markdown', markdown: 'markdown',
  json: 'json',
  txt: 'text', text: 'text', log: 'text',
  js: 'text', jsx: 'text', mjs: 'text', cjs: 'text',
  ts: 'text', tsx: 'text',
  py: 'text', rb: 'text', go: 'text', rs: 'text',
  java: 'text', kt: 'text', kts: 'text', swift: 'text',
  c: 'text', cc: 'text', cpp: 'text', h: 'text', cs: 'text', php: 'text',
  sh: 'text', ps1: 'text', sql: 'text', xml: 'text',
  yml: 'text', yaml: 'text', toml: 'text',
};

/** The safe preview kind for a file path, or null when the file should not be previewed. */
export function previewKindForPath(path: string): PreviewLanguage | null {
  const ext = (path.split('.').pop() ?? '').toLowerCase();
  return KIND_BY_EXTENSION[ext] ?? null;
}

/** The first safe file to preview, with HTML first when the run made a page. */
export function previewableFile(files: ReadonlyArray<PreviewableFile>): SafePreviewChoice | null {
  const choices: SafePreviewChoice[] = [];
  for (const file of files) {
    const language = previewKindForPath(file.path);
    if (language) choices.push({ file, language });
  }
  return choices.find((c) => c.language === 'html') ?? choices[0] ?? null;
}

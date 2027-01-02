/**
 * Pure website preview helpers for Coding Mode. A generated site can have several files: index.html, styles.css and app.js.
 * A WebView given only the HTML cannot load those local files, so this module inlines them into one protected document.
 * It also checks the files before the preview opens and extracts the visible text for verification. No store, model or
 * device call lives here, so the website workflow is easy to test.
 */
import { previewDocument } from '../services/sandbox/previewDocument';
import { checkHtml, checkCss } from '../services/sandbox/markupCheck';
import { checkJsBrackets } from './editChecks';

export interface SiteFile {
  path: string;
  content: string;
}

export interface SitePreviewBuild {
  entryPath: string | null;
  document: string | null;
  missing: string[];
  error?: string;
}

const normPath = (path: string): string => path.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '').replace(/\/+/g, '/');
const extOf = (path: string): string => (normPath(path).split('.').pop() ?? '').toLowerCase();
const dirOf = (path: string): string => {
  const parts = normPath(path).split('/');
  parts.pop();
  return parts.join('/');
};

/** Resolves a relative link from the entry page to a path inside the site folder. External links return null. */
function resolveLocal(reference: string, entryPath: string): string | null {
  const raw = reference.trim().replace(/&amp;/g, '&');
  if (!raw || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(raw)) return null;
  const clean = raw.split(/[?#]/)[0].replace(/\\/g, '/');
  if (!clean) return null;
  const parts = clean.startsWith('/') ? [] : dirOf(entryPath).split('/').filter(Boolean);
  for (const part of clean.replace(/^\/+/, '').split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (!parts.length) return null;
      parts.pop();
    } else parts.push(part);
  }
  return parts.join('/');
}

/** Picks the page to show: an explicit page, else index.html, else the first HTML file. */
export function findHtmlEntry(files: SiteFile[], preferred?: string): string | null {
  const html = files.filter((f) => ['html', 'htm'].includes(extOf(f.path)));
  if (!html.length) return null;
  const wanted = preferred ? normPath(preferred) : '';
  if (wanted) {
    const exact = html.find((f) => normPath(f.path).toLowerCase() === wanted.toLowerCase());
    if (exact) return normPath(exact.path);
  }
  const exactIndex = html.find((f) => normPath(f.path).toLowerCase() === 'index.html' || normPath(f.path).toLowerCase() === 'index.htm');
  if (exactIndex) return normPath(exactIndex.path);
  const shallowIndex = html
    .map((f) => normPath(f.path))
    .filter((p) => p.toLowerCase().endsWith('/index.html') || p.toLowerCase().endsWith('/index.htm'))
    .sort((a, b) => a.split('/').length - b.split('/').length)[0];
  if (shallowIndex) return shallowIndex;
  return normPath(html[0].path);
}

function escapeClosingTag(text: string, tag: 'script' | 'style'): string {
  return text.replace(new RegExp(`</${tag}`, 'gi'), `<\\/${tag}`);
}

/** Inlines local stylesheets and scripts, removes the page's own CSP, and wraps it in the protected preview page. */
export function buildSitePreview(files: SiteFile[], preferred?: string): SitePreviewBuild {
  const entryPath = findHtmlEntry(files, preferred);
  if (!entryPath) return { entryPath: null, document: null, missing: [], error: 'No HTML file was found. Write index.html, or call create_web_page for a one-file page.' };
  const byPath = new Map<string, SiteFile>();
  for (const file of files) byPath.set(normPath(file.path).toLowerCase(), { path: normPath(file.path), content: file.content });
  const entry = byPath.get(entryPath.toLowerCase());
  if (!entry) return { entryPath, document: null, missing: [], error: `The entry page ${entryPath} is missing.` };
  const missing = new Set<string>();
  let html = entry.content.replace(/<meta\b[^>]*http-equiv\s*=\s*["']?content-security-policy["']?[^>]*>/gi, '');
  html = html.replace(/<link\b[^>]*>/gi, (tag) => {
    if (!/\brel\s*=\s*["']?[^"'>]*stylesheet/i.test(tag)) return tag;
    const href = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
    const ref = href?.[1] ?? href?.[2] ?? href?.[3] ?? '';
    const local = resolveLocal(ref, entryPath);
    if (!local) return tag;
    const asset = byPath.get(local.toLowerCase());
    if (!asset) { missing.add(local); return `<!-- Missing stylesheet: ${local} -->`; }
    return `<style data-atlas-source="${local}">${escapeClosingTag(asset.content, 'style')}</style>`;
  });
  html = html.replace(/<script\b([^>]*?)\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))([^>]*)>\s*<\/script>/gi, (tag, ...groups: string[]) => {
    const [, dq, sq, bare] = groups;
    const ref = dq ?? sq ?? bare ?? '';
    const local = resolveLocal(ref, entryPath);
    if (!local) return tag;
    const asset = byPath.get(local.toLowerCase());
    if (!asset) { missing.add(local); return `<!-- Missing script: ${local} -->`; }
    return `<script data-atlas-source="${local}">${escapeClosingTag(asset.content, 'script')}</script>`;
  });
  return {
    entryPath,
    document: previewDocument('html', html, { allowScripts: true }),
    missing: [...missing],
  };
}

/** Finds structure problems in the generated HTML, CSS and JavaScript files. */
export function siteProblems(files: SiteFile[], preferred?: string): string[] {
  const problems: string[] = [];
  const entry = findHtmlEntry(files, preferred);
  if (!entry) return ['No HTML page was found. A website needs at least one .html file.'];
  for (const raw of files) {
    const path = normPath(raw.path);
    const ext = extOf(path);
    if (ext === 'html' || ext === 'htm') {
      for (const issue of checkHtml(raw.content)) problems.push(`${path}:${issue.line}: ${issue.message}`);
    } else if (ext === 'css') {
      for (const issue of checkCss(raw.content)) problems.push(`${path}:${issue.line}: ${issue.message}`);
    } else if (['js', 'mjs', 'cjs'].includes(ext)) {
      for (const issue of checkJsBrackets(raw.content)) problems.push(`${path}:${issue.line}: ${issue.message}`);
    }
    if (raw.content.length > 200_000) problems.push(`${path}: the file is too large to check safely (over 200,000 characters).`);
    if (problems.length >= 12) break;
  }
  const built = buildSitePreview(files, entry);
  for (const name of built.missing) problems.push(`${entry}: links to ${name}, but that file was not written.`);
  return [...new Set(problems)].slice(0, 12);
}

/** Plain visible text of a preview page, for a short check that something was rendered. */
export function extractVisibleText(html: string): string {
  const withoutCode = html
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<head\b[\s\S]*?<\/head>/gi, ' ');
  const text = withoutCode
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
  return text.slice(0, 2000);
}

/** The longest useful error text sent back to the model or shown to the person. */
export function boundSiteError(text: string, max = 1800): string {
  const clean = text.trim();
  return clean.length > max ? `${clean.slice(0, max)}\n[... the rest is hidden]` : clean;
}

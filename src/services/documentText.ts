/**
 * Pure helpers for reading documents: which extensions Atlas reads, the extension of a name, the name to read a picked file by,
 * and one page of a long text. Kept apart from documentService so they are tested without the file system.
 */
import { OFFICE_EXTENSIONS } from './officeExtract';

// File extensions we can read as text
export const TEXT_EXTENSIONS = ['.txt', '.text', '.md', '.markdown', '.csv', '.tsv', '.json', '.xml', '.html', '.htm', '.log', '.srt', '.vtt', '.css', '.mjs', '.cjs', '.py', '.js', '.ts', '.jsx', '.tsx', '.java', '.c', '.cpp', '.h', '.swift', '.kt', '.go', '.rs', '.rb', '.php', '.sql', '.sh', '.yaml', '.yml', '.toml', '.ini', '.cfg', '.conf'];

// PDF extension handled separately via native module
export const PDF_EXTENSION = '.pdf';

/** Picker types for files whose name has no extension (common for Android downloads and shared files). */
const MIME_EXTENSIONS: Record<string, string> = {
  'text/plain': '.txt', 'text/csv': '.csv', 'text/comma-separated-values': '.csv', 'text/tab-separated-values': '.tsv',
  'text/markdown': '.md', 'text/x-markdown': '.md', 'text/html': '.html', 'application/json': '.json', 'text/json': '.json',
  'application/xml': '.xml', 'text/xml': '.xml', 'application/pdf': PDF_EXTENSION, 'application/rtf': '.rtf', 'text/rtf': '.rtf',
  'application/epub+zip': '.epub',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
  'application/vnd.oasis.opendocument.text': '.odt', 'application/vnd.oasis.opendocument.spreadsheet': '.ods',
  'application/vnd.oasis.opendocument.presentation': '.odp',
};

/** The extension of a file name (".csv"), or "" when it has none. A dot in a folder name is not an extension. */
export function fileExtension(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  const dot = base.lastIndexOf('.');
  return dot > 0 && dot < base.length - 1 ? base.slice(dot).toLowerCase() : '';
}

/**
 * The name to read a picked file by. Android often gives a downloaded or shared file a name with no extension, or one the app
 * does not know (".dat"), while the picker still reports its type; the type's extension is then added so the file is read by
 * what it is. A name that already has a readable extension is kept.
 */
export function readableFileName(name: string, mimeType?: string | null): string {
  const type = (mimeType ?? '').split(';')[0].trim().toLowerCase();
  const fromType = MIME_EXTENSIONS[type];
  const ext = fileExtension(name);
  const known = ext === PDF_EXTENSION || TEXT_EXTENSIONS.includes(ext) || OFFICE_EXTENSIONS.includes(ext);
  if (known || !fromType) return name;
  return `${name}${fromType}`;
}

/** UTF-8 decoding left a replacement character, or the text holds zero bytes (UTF-16 read as UTF-8). */
export const looksMisdecoded = (text: string): boolean => text.includes('\uFFFD') || text.includes('\u0000');


/** One page of a document's text, with where it sits and how to read on. */
export function textPage(all: string, at: { start: number; end: number; truncated: boolean }): string {
  const { start, end, truncated } = at;
  const next = Math.min(end, all.length);
  const page = all.slice(start, next);
  const count = truncated ? ' or more' : ` of ${all.length}`;
  return next < all.length || truncated
    ? `${page}\n\n[Showing characters ${start}-${next}${count}. Use offset=${next} to continue.]`
    : page;
}

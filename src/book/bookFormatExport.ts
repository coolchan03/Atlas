/**
 * Proper book files (6x9 typeset PDF, EPUB 3, DOCX and Markdown) built from a project's book
 * text through the existing delivery pipeline, then offered to the person's save dialog.
 */
import RNFS from 'react-native-fs';
import type { BookBrief, Manuscript } from './manuscript';
import { exportFinalBookFormats, type FinalBookExports } from './bookDelivery';
import type { BookFileSystem } from './bookTypeset';
import type { PdfFontOverrides } from '../services/pdf/pdfFonts';
import { safeFileName, saveExistingFile } from '../study/exportFiles';
import { loadBookManuscript } from './bookSource';

export type BookFileFormat = 'pdf' | 'epub' | 'docx' | 'markdown';

const FORMAT_LABEL: Record<BookFileFormat, string> = { pdf: 'PDF', epub: 'EPUB', docx: 'Word', markdown: 'Markdown' };
const FORMAT_MIME: Record<BookFileFormat, string> = {
  pdf: 'application/pdf',
  epub: 'application/epub+zip',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  markdown: 'text/markdown',
};
export const FORMAT_EXTENSION: Record<BookFileFormat, string> = { pdf: 'pdf', epub: 'epub', docx: 'docx', markdown: 'md' };

function deviceFs(outDir: string, tmpDir: string): BookFileSystem {
  return {
    outDir, tmpDir,
    writeBase64: (path, base64) => RNFS.writeFile(path, base64, 'base64'),
    readBase64: (path) => RNFS.readFile(path, 'base64'),
    move: (from, to) => RNFS.moveFile(from, to),
    exists: (path) => RNFS.exists(path),
    unlink: (path) => RNFS.unlink(path),
    mkdir: (path) => RNFS.mkdir(path).catch(() => undefined),
  };
}

export interface BookExportDeps {
  /** For tests: memory file system instead of the device cache. */
  fs?: BookFileSystem;
  /** For tests: save picker replacement. */
  save?: (path: string, fileName: string, mimeType: string) => Promise<string | null>;
  /** For tests: custom loader. */
  load?: (projectId: string, runId?: string) => Promise<Manuscript>;
  /** For tests: custom pipeline. */
  runExport?: typeof exportFinalBookFormats;
}

export interface ExportBookInput {
  projectId: string;
  format: BookFileFormat;
  runId?: string;
  brief?: BookBrief;
  fonts?: PdfFontOverrides;
  now?: Date;
  deps?: BookExportDeps;
}

export interface ExportBookResult {
  ok: boolean;
  format: BookFileFormat;
  fileName: string | null;
  title: string;
  path?: string;
  editorial: string;
  message: string;
}

function failureReason(exports: FinalBookExports, format: BookFileFormat): string {
  if (format === 'pdf') return exports.pdf.reason || exports.pdf.validation?.blockingIssues.map((issue) => issue.message).join(' ') || 'The PDF did not pass its reopen checks.';
  const record = exports[format];
  return record.reason || `The ${FORMAT_LABEL[format]} file did not pass validation.`;
}

/** Builds, validates, reopens and saves one proper book file. The original project documents are never changed. */
export async function exportBookFile(input: ExportBookInput): Promise<ExportBookResult> {
  const deps = input.deps ?? {};
  const load = deps.load ?? loadBookManuscript;
  const save = deps.save ?? saveExistingFile;
  const runExport = deps.runExport ?? exportFinalBookFormats;
  const manuscript = await load(input.projectId, input.runId);
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const outDir = `${RNFS.CachesDirectoryPath}/book-export-${stamp}`;
  const tmpDir = `${RNFS.CachesDirectoryPath}/book-export-tmp-${stamp}`;
  const fs = deps.fs ?? deviceFs(outDir, tmpDir);
  const ownFs = !deps.fs;
  try {
    const exported = await runExport({
      manuscript, brief: input.brief ?? { genre: 'fiction' }, fs,
      now: input.now, fonts: input.fonts, projectId: input.projectId,
    });
    const path = input.format === 'pdf' ? exported.pdf.finalPath : exported[input.format].path;
    const ok = input.format === 'pdf' ? exported.pdf.ok : exported[input.format].ok;
    if (!ok || !path) {
      return {
        ok: false, format: input.format, fileName: null, title: manuscript.title, editorial: exported.editorial.label,
        message: `The ${FORMAT_LABEL[input.format]} book could not be made: ${failureReason(exported, input.format)}`,
      };
    }
    const saved = await save(path, safeFileName(manuscript.title, FORMAT_EXTENSION[input.format]), FORMAT_MIME[input.format]);
    if (!saved) {
      return {
        ok: true, format: input.format, fileName: null, title: manuscript.title, path, editorial: exported.editorial.label,
        message: `The ${FORMAT_LABEL[input.format]} book was ready, but you closed the save dialog. It was not saved.`,
      };
    }
    return {
      ok: true, format: input.format, fileName: saved, title: manuscript.title, path, editorial: exported.editorial.label,
      message: `Saved "${saved}" as a ${FORMAT_LABEL[input.format]} book. ${exported.editorial.label}`,
    };
  } finally {
    if (ownFs) {
      await RNFS.unlink(outDir).catch(() => undefined);
      await RNFS.unlink(tmpDir).catch(() => undefined);
    }
  }
}

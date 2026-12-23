/** Shared local reader for statement PDFs and photos: selectable PDF text, platform OCR, then vision when needed. */
import RNFS from 'react-native-fs';
import { localUniqueId } from '../../utils/uniqueId';
import { pdfExtractPages, pdfPageCount, pdfRenderPage } from '../../services/pdfExtractor';
import { readPictureText, toUri } from '../../services/textReader';
import { llmService } from '../../services/llm';
import { runBackgroundJob } from '../../services/llmJobQueue';
import { emptyRules, type ClientBookRules } from './classify';
import { processStatement, type StatementResult } from './processStatement';
import { readStatementFile, type PageReaders } from './statementFile';
import { yearFromName } from './readStatement';
import {
  createStatementRunLog, recordStageAsync, safeErrorMessage, setLastStatementRunLog, type StatementRunLog,
} from './statementAudit';

const RENDER_WIDTH = 2000;

const visionReady = (): boolean => {
  try { return llmService.isModelLoaded() && llmService.supportsVision(); } catch { return false; }
};

function visuallyReconciles(result: StatementResult): boolean {
  const { read, check } = result;
  return check.status === 'ties' && read.pageSources.every((source) => source === 'vision') &&
    read.unreadable.length === 0 && read.balanceBreaks.length === 0 &&
    read.sectionTotals.every((section) => section.statedCents === section.rowsCents) &&
    (read.summary.inCents === undefined || read.summary.inCents === check.inCents) &&
    (read.summary.outCents === undefined || read.summary.outCents === check.outCents);
}

async function askPictureModel(imagePath: string, prompt: string): Promise<string> {
  return runBackgroundJob(async () => {
    const msg = { id: localUniqueId('stmt'), role: 'user' as const, content: prompt, timestamp: Date.now(), attachments: [{ id: localUniqueId('img'), type: 'image' as const, uri: toUri(imagePath), mimeType: 'image/png' }] };
    return String(await llmService.generateResponse([msg], { disableThinking: true, requireVision: true }));
  }, { maxWaitMs: 10 * 60_000, label: 'Reading a bank statement page' });
}

function readers(progress: (text: string) => void, forceVision = false, log?: StatementRunLog): PageReaders {
  const drawn = new Set<string>();
  return {
    log,
    pageCount: (path) => pdfPageCount(path),
    pageText: async (path, index) => (await pdfExtractPages(path, index, 1))[0] ?? '',
    renderPage: async (path, index) => { const image = await pdfRenderPage(path, index, RENDER_WIDTH); drawn.add(image); return image; },
    ocr: async (image) => { const pieces = await readPictureText(image); if (!pieces) throw new Error('No text reader on this device'); return pieces; },
    // Statement images and scanned pages use on-device OCR first. Give the vision
    // model to page transcription only on the explicit failed-tie re-read below.
    vision: forceVision && visionReady() ? askPictureModel : undefined,
    // Printed check images need a separate payee/memo extraction pass; this does
    // not replace OCR for transaction rows or determine whether balances tie.
    checkVision: visionReady() ? askPictureModel : undefined,
    forceVision,
    discard: async (image) => { if (drawn.delete(image)) await RNFS.unlink(image.replace(/^file:\/\//, '')).catch(() => undefined); },
    progress,
  };
}

/** Read and prove a statement using the same local extraction/OCR/vision sequence on every feature path. */
export async function readStatementOnDevice(
  file: { name: string; path: string },
  options: { year?: number; progress?: (text: string) => void; rules?: ClientBookRules; log?: StatementRunLog } = {},
): Promise<StatementResult> {
  const year = options.year ?? yearFromName(file.name) ?? new Date().getFullYear();
  const progress = options.progress ?? (() => undefined);
  const rules = options.rules ?? emptyRules();
  const log = options.log ?? createStatementRunLog(file.name);
  if (!options.log) setLastStatementRunLog(log);
  // One page failing is handled inside the file reader (with a note); an unopenable file becomes a plain error
  // with the stage log kept, so a first-use PDF never takes the app down.
  const first = await recordStageAsync(log, 'read_file', () => readStatementFile(file, readers(progress, false, log), year));
  let statement = recordStageStage(log, 'process', () => processStatement({ fileName: file.name, pages: first.pages }, rules, { pictures: first.pictures, notes: first.notes, year }));
  if ((statement.check.status === 'off' || statement.read.unreadable.length > 0) && visionReady()) {
    const kind = file.name.toLowerCase().endsWith('.pdf') ? 'PDF' : 'picture';
    progress(`The balances do not tie or some text could not be read. Re-reading the ${kind} pages with the picture model to check the extracted figures.`);
    try {
      const visual = await recordStageAsync(log, 'vision_reread', () => readStatementFile(file, readers(progress, true, log), year));
      const verified = processStatement({ fileName: file.name, pages: visual.pages }, rules, { pictures: visual.pictures, notes: visual.notes, year });
      if (visuallyReconciles(verified)) statement = verified;
      else statement = { ...statement, notes: [...statement.notes, `The picture-model re-read also did not prove the statement balances (${verified.check.headline}). The original extracted figures are kept for review.`] };
    } catch (e) {
      statement = { ...statement, notes: [...statement.notes, `The picture-model re-read could not finish (${safeErrorMessage(e)}). The original extracted figures are kept for review.`] };
    }
  }
  return statement;
}

/** Records a synchronous processing stage in the statement log. */
function recordStageStage<T>(log: StatementRunLog, stage: string, work: () => T): T {
  const started = Date.now();
  try {
    const value = work();
    log.stages.push({ stage, ok: true, ms: Date.now() - started });
    return value;
  } catch (error) {
    log.stages.push({ stage, ok: false, ms: Date.now() - started, detail: safeErrorMessage(error) });
    throw error;
  }
}

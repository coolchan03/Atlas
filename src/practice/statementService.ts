/**
 * A client's bank statements on the device. Statements the person adds are read one at a time (PDF text first, then the
 * device's text reader, then the picture model), proved against their balances, and written to the client's folder in
 * the workspace as CSVs: Clients/<client>/Bank statements/. What was read and the person's corrections are kept in that
 * folder too, so the CSVs can be rewritten whenever a correction is made. Nothing leaves the device.
 */
import RNFS from 'react-native-fs';
import { workspaceDir } from '../atlasTools/deviceTools';
import { readStatementFile, type PageReaders } from '../accounting/bankStatements/statementFile';
import { processStatement } from '../accounting/bankStatements/processStatement';
import { yearFromName, type Direction } from '../accounting/bankStatements/readStatement';
import { addStatement, bookFiles, correct, loadBook, removeStatement, safeName, saveBook, setChart, viewBook, type ClientBook, type StatementView } from '../accounting/bankStatements/clientBook';
import { documentService } from '../services/documentService';
import { pdfExtractPages, pdfPageCount, pdfRenderPage } from '../services/pdfExtractor';
import { readPictureText, toUri } from '../services/textReader';
import { llmService } from '../services/llm';
import { runBackgroundJob } from '../services/llmJobQueue';
import { localUniqueId } from '../utils/uniqueId';
import type { Client } from './clients';

const BOOK_FILE = '.atlas-statements.json';
/** Wide enough for the small print on a statement page. */
const RENDER_WIDTH = 2000;

export const statementsFolder = async (client: Pick<Client, 'name'>): Promise<string> => `${await workspaceDir()}/Clients/${safeName(client.name)}/Bank statements`;

interface Saved { book: ClientBook; written: string[] }

async function load(folder: string): Promise<Saved> {
  const path = `${folder}/${BOOK_FILE}`;
  const json = (await RNFS.exists(path)) ? await RNFS.readFile(path, 'utf8') : null;
  const written = (() => { try { const w = JSON.parse(json ?? '{}').written; return Array.isArray(w) ? w.map(String) : []; } catch { return []; } })();
  return { book: loadBook(json), written };
}

/** Saves the book and rewrites every CSV from it; CSVs of removed statements are deleted. */
async function save(folder: string, saved: Saved, clientName: string): Promise<Saved> {
  await RNFS.mkdir(folder);
  const files = bookFiles(saved.book, clientName);
  for (const f of files) await RNFS.writeFile(`${folder}/${f.name}`, f.content, 'utf8');
  const names = files.map((f) => f.name);
  for (const old of saved.written) if (!names.includes(old) && !old.includes('/')) await RNFS.unlink(`${folder}/${old}`).catch(() => undefined);
  await RNFS.writeFile(`${folder}/${BOOK_FILE}`, JSON.stringify({ ...JSON.parse(saveBook(saved.book)), written: names }), 'utf8');
  return { book: saved.book, written: names };
}

const visionReady = (): boolean => { try { return llmService.isModelLoaded() && llmService.supportsVision(); } catch { return false; } };

function visuallyReconciles(result: ReturnType<typeof processStatement>): boolean {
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

/** The device's ways of reading a page. Pictures drawn from a PDF are removed once read; the person's own files never are. */
function deviceReaders(progress: (text: string) => void, forceVision = false): PageReaders {
  const drawn = new Set<string>();
  return {
    pageCount: (path) => pdfPageCount(path),
    pageText: async (path, index) => (await pdfExtractPages(path, index, 1))[0] ?? '',
    renderPage: async (path, index) => { const image = await pdfRenderPage(path, index, RENDER_WIDTH); drawn.add(image); return image; },
    ocr: async (image) => { const pieces = await readPictureText(image); if (!pieces) throw new Error('No text reader on this device'); return pieces; },
    vision: visionReady() ? askPictureModel : undefined,
    forceVision,
    discard: async (image) => { if (drawn.delete(image)) await RNFS.unlink(image.replace(/^file:\/\//, '')).catch(() => undefined); },
    progress,
  };
}

export interface AddedFile { fileName: string; outcome: 'added' | 'same' | 'failed'; text: string }

export interface BookState { folder: string; book: ClientBook; views: StatementView[] }

const stateOf = (folder: string, book: ClientBook): BookState => ({ folder, book, views: viewBook(book) });

export async function openBook(client: Client): Promise<BookState> {
  const folder = await statementsFolder(client);
  return stateOf(folder, (await load(folder)).book);
}

const SUPPORTED = /\.(pdf|png|jpe?g|webp|bmp|tiff?|heic)$/i;

/**
 * Reads the picked statements one after another and adds each to the client's book. A file that cannot be read is
 * reported and the rest carry on. The CSVs are written after each statement, so work already done is kept.
 */
export async function addStatements(client: Client, picked: Array<{ name: string; uri: string }>, progress: (text: string) => void): Promise<{ state: BookState; results: AddedFile[] }> {
  const folder = await statementsFolder(client);
  let saved = await load(folder);
  const results: AddedFile[] = [];
  for (const [i, file] of picked.entries()) {
    const prefix = picked.length > 1 ? `${i + 1} of ${picked.length}, ` : '';
    if (!SUPPORTED.test(file.name)) { results.push({ fileName: file.name, outcome: 'failed', text: 'Only PDF statements and pictures (PNG, JPG) can be read.' }); continue; }
    try {
      const year = yearFromName(file.name);
      const result = await documentService.withLocalCopy(file.uri, file.name, async (path) => {
        const readersProgress = (t: string) => progress(prefix + t);
        const firstRead = await readStatementFile({ name: file.name, path }, deviceReaders(readersProgress), year ?? new Date().getFullYear());
        let statement = processStatement({ fileName: file.name, pages: firstRead.pages }, saved.book.rules, { pictures: firstRead.pictures, notes: firstRead.notes, year });
        if (file.name.toLowerCase().endsWith('.pdf') && statement.check.status === 'off' && visionReady()) {
          readersProgress('The balances do not tie. Re-reading the PDF pages with the picture model to check the extracted figures.');
          try {
            const visualRead = await readStatementFile({ name: file.name, path }, deviceReaders(readersProgress, true), year ?? new Date().getFullYear());
            const visualStatement = processStatement({ fileName: file.name, pages: visualRead.pages }, saved.book.rules, { pictures: visualRead.pictures, notes: visualRead.notes, year });
            if (visuallyReconciles(visualStatement)) statement = visualStatement;
            else statement = {
              ...statement,
              notes: [...statement.notes, `The picture-model re-read also did not prove the statement balances (${visualStatement.check.headline}). The original extracted figures are kept for review.`],
            };
          } catch (e) {
            statement = {
              ...statement,
              notes: [...statement.notes, `The picture-model re-read could not finish (${e instanceof Error ? e.message : 'unknown error'}). The original extracted figures are kept for review.`],
            };
          }
        }
        return statement;
      });
      if (!result.read.rows.length) { results.push({ fileName: file.name, outcome: 'failed', text: 'No transactions were found. If it is a scan, load a model that can see pictures and add it again.' }); continue; }
      const outcome = addStatement(saved.book, result, { id: localUniqueId('stmt'), at: Date.now() });
      if (outcome.sameAs) { results.push({ fileName: file.name, outcome: 'same', text: `Already added as ${outcome.sameAs}.` }); continue; }
      saved = await save(folder, { ...saved, book: outcome.book }, client.name);
      results.push({ fileName: file.name, outcome: 'added', text: result.check.headline });
    } catch (e) {
      results.push({ fileName: file.name, outcome: 'failed', text: e instanceof Error ? e.message : 'It could not be read.' });
    }
  }
  return { state: stateOf(folder, saved.book), results };
}

async function change(client: Client, edit: (book: ClientBook) => ClientBook): Promise<BookState> {
  const folder = await statementsFolder(client);
  const saved = await load(folder);
  const next = await save(folder, { ...saved, book: edit(saved.book) }, client.name);
  return stateOf(folder, next.book);
}

/** Keeps the person's vendor name, category or check payee for this client, and rewrites every CSV with it. */
export const correctVendor = (client: Client, fix: { key: string; direction: Direction; vendor?: string; category?: string; check?: { number: string; memo?: string } }) => change(client, (b) => correct(b, fix));
export const forgetStatement = (client: Client, id: string) => change(client, (b) => removeStatement(b, id));
export const changeChart = (client: Client, chart: string[]) => change(client, (b) => setChart(b, chart));

export const combinedCsvPath = (state: BookState, client: Pick<Client, 'name'>): string => `${state.folder}/${safeName(client.name)} all statements.csv`;

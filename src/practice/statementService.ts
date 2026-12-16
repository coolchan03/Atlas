/**
 * A client's bank statements on the device. Statements the person adds are read one at a time (PDF text first, then the
 * device's text reader, then the picture model), proved against their balances, and written to the client's folder in
 * the workspace as CSVs: Clients/<client>/Bank statements/. What was read and the person's corrections are kept in that
 * folder too, so the CSVs can be rewritten whenever a correction is made. Nothing leaves the device.
 */
import RNFS from 'react-native-fs';
import { workspaceDir } from '../atlasTools/deviceTools';
import { readStatementOnDevice } from '../accounting/bankStatements/readOnDevice';
import { yearFromName, type Direction } from '../accounting/bankStatements/readStatement';
import { addStatement, bookFiles, correct, loadBook, removeStatement, safeName, saveBook, setChart, viewBook, type ClientBook, type StatementView } from '../accounting/bankStatements/clientBook';
import { documentService } from '../services/documentService';
import { localUniqueId } from '../utils/uniqueId';
import type { Client } from './clients';

const BOOK_FILE = '.atlas-statements.json';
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
        return readStatementOnDevice({ name: file.name, path }, { year, progress: readersProgress, rules: saved.book.rules });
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

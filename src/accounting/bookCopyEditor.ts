import { NativeModules, Platform } from 'react-native';
import { pick, saveDocuments, types, isErrorWithCode, errorCodes } from '@react-native-documents/picker';
import { decodeBook, type LedgerBook } from './book';
import { verifyEditedBook } from './bookEditPlan';
import { previewBookChanges, type BookChangePlan } from './bookJournalPlan';
import { scheduledNativeChanges } from './bookScheduledEdit';

interface CopyBridge {
  prepare(uri: string, rootId: string): Promise<string>;
  apply(id: string, plan: string): Promise<string>;
  allocateJournalIds?(count: number): Promise<string>;
  clearOutput(id: string): Promise<boolean>;
  discard(id: string): Promise<boolean>;
}
export interface BookEditSession { id: string; book: LedgerBook }
export interface SavedBookCopy { name: string; raw: string }
const native = (): CopyBridge | undefined => Platform.OS === 'android' ? NativeModules.AtlasGnuCashCopyEdit : undefined;
function bridge(): CopyBridge {
  const api = native();
  if (!api || typeof api.prepare !== 'function' || typeof api.apply !== 'function' || typeof api.clearOutput !== 'function' || typeof api.discard !== 'function') throw new Error('This build does not contain the protected GnuCash editor.');
  return api;
}
export function bookCopyEditorAvailable(): boolean { try { bridge(); return true; } catch { return false; } }
function canceled(e: unknown): boolean { return isErrorWithCode(e) && e.code === errorCodes.OPERATION_CANCELED; }
const idPattern = /^[a-f0-9-]{36}$/;
export async function chooseBookEditSession(rootId: string): Promise<BookEditSession | null> {
  const api = bridge();
  let file: { uri: string } | undefined;
  try { [file] = await pick({ type: [types.allFiles], mode: 'open', allowMultiSelection: false }); }
  catch (e) { if (canceled(e)) return null; throw e; }
  if (!file) return null;
  const result = JSON.parse(await api.prepare(file.uri, rootId)) as { id?: string; raw?: string };
  if (typeof result.id !== 'string' || !idPattern.test(result.id)) throw new Error('Invalid editing session.');
  try {
    if (typeof result.raw !== 'string') throw new Error('The editing snapshot is invalid.');
    const book = decodeBook(result.raw);
    if (book.rootId !== rootId) throw new Error('Select the GnuCash file belonging to this company.');
    return { id: result.id, book };
  } catch (e) { await api.discard(result.id).catch(() => undefined); throw e; }
}
export async function discardBookEditSession(session: BookEditSession): Promise<void> { await bridge().discard(session.id); }
export function journalCreationAvailable(): boolean { return typeof native()?.allocateJournalIds === 'function'; }
export async function allocateJournalIds(count: number): Promise<string[]> {
  const api = bridge();
  if (!api.allocateJournalIds || !Number.isSafeInteger(count) || count < 1 || count > 101) throw new Error('Identifier allocation is unavailable or the count is invalid.');
  const ids = JSON.parse(await api.allocateJournalIds(count));
  if (!Array.isArray(ids) || ids.length !== count || ids.some(id => typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id)) || new Set(ids).size !== count) throw new Error('Invalid native journal identifiers.');
  return ids;
}
export async function saveEditedBookCopy(session: BookEditSession, plan: BookChangePlan): Promise<SavedBookCopy | null> {
  const api = bridge();
  const expected = previewBookChanges(session.book, plan);
  try {
    const nativePlan = { ...plan, scheduled: plan.scheduled?.length ? scheduledNativeChanges(session.book, plan.scheduled) : undefined };
    const result = JSON.parse(await api.apply(session.id, JSON.stringify(nativePlan))) as { uri?: string; name?: string; raw?: string };
    if (typeof result.uri !== 'string' || !result.uri.startsWith('file://') || typeof result.name !== 'string' ||
        !/^Atlas-GnuCash-edited-[a-f0-9-]{36}\.gnucash$/.test(result.name) || typeof result.raw !== 'string') throw new Error('Invalid working-copy response.');
    verifyEditedBook(expected, decodeBook(result.raw));
    // Always Save As, with a unique new name. The original provider URI is not retained or written.
    const [saved] = await saveDocuments({ sourceUris: [result.uri], mimeType: 'application/octet-stream', fileName: result.name, copy: true });
    if (!saved || !saved.name || !saved.uri || ('error' in saved && saved.error)) throw new Error('The storage provider did not confirm the saved copy.');
    return {name:saved.name,raw:result.raw};
  } catch (e) { if (canceled(e)) return null; throw e; }
  finally { await api.clearOutput(session.id).catch(() => undefined); }
}

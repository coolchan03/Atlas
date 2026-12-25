import { logIgnored } from '../../utils/logIgnored';
import { contentHash, convertForIndexing } from './convert';
import { structureAwareChunks } from './structure';
import { noteIfStandard, noteTaxSource } from '../../standards/officialDocs';
import { ragDatabase } from './database';
import { indexProtectedFile, replaceIndexedFile } from './replacement';
import { pagedChunksWithScans } from './pageChunks';
import {openOcrCheckpoint,clearOcrCheckpoints} from './ocrCheckpoint';
import { IndexStopped } from './indexControl';
import { scopeOf } from './scope';
import { chunkDocument } from './chunking';
import { retrievalService } from './retrieval';
import { embeddingService } from './embedding';
import { documentService } from '../documentService';
import logger from '../../utils/logger';
import RNFS from 'react-native-fs';
import { protectedVault, isVaultDocId, newVaultDocId, type VaultDoc } from '../../stores/protectedProjectVault';
import { isProtectedProject } from './knowledgeSource';
import { projectNoteFileName, projectNoteTarget, type ProjectNoteTarget } from './projectNoteTarget';
import { localUniqueId } from '../../utils/uniqueId';

/** Files Atlas wrote itself (saved research reports) go when their document is removed;
 *  documents the user imported from elsewhere are left alone. */
export const APP_OWNED_DOC_DIR = 'atlas-research-reports';
/** A protected project keeps only encrypted text: drop the plain copy Atlas made of the file. */
async function removeOwnCopy(path: string | undefined): Promise<void> {
  if (!path) return;
  // Another document (any project) may still use the same file: leave it then.
  try { if (ragDatabase.isPathIndexed(path)) return; } catch (skippedError) { /* index unavailable: be safe below */ logIgnored('index.ts line 26')(skippedError); }
  const own = [RNFS.DocumentDirectoryPath, RNFS.CachesDirectoryPath].some(root => root && path.startsWith(`${root}/`));
  if (own) await RNFS.unlink(path).catch(() => undefined);
}
async function removeAppOwnedCopy(path: string | undefined): Promise<void> {
  if (!path || !path.startsWith(`${RNFS.DocumentDirectoryPath}/${APP_OWNED_DOC_DIR}/`)) return;
  await RNFS.unlink(path).catch(() => undefined);
}

;
export type { RagDocument, RagSearchResult } from './database';
;
export { chunkDocument } from './chunking';
export { retrievalService } from './retrieval';
;

interface IndexProgress {
  stage: 'extracting' | 'chunking' | 'indexing' | 'embedding' | 'done';
  message: string;
}

interface IndexDocumentParams {
  projectId: string;
  filePath: string;
  fileName: string;
  fileSize: number;
  onProgress?: (progress: IndexProgress) => void;
  /** Allow a document with the same name (an update that replaces the old version afterwards). */
  replaceExisting?: boolean;
  replacesDocId?: number;
  /** User-authored shared notes can be shorter than an imported document passage. */
  sharedNote?: boolean;
  /** A safe point (between scanned pages): resolves false when the person pressed stop. */
  gate?: () => Promise<boolean>;
  readMixedScans?: boolean;
}

/** What to tell the person when pages were read from pictures (a model can misread them) or could not be read. */
function scanNote(paged: import('./pageChunks').PagedResult | null): string {
  if (!paged) return '';
  const read = paged.ocrPages.length ? `${paged.ocrPages.length} scanned page${paged.ocrPages.length === 1 ? ' was' : 's were'} read from pictures, so check numbers in them. ` : '';
  const left = paged.skipped ? `${paged.skipped} page${paged.skipped === 1 ? '' : 's'} could not be read (no usable scan text, no compatible vision model, or a processing limit).` : '';
  const coverage = paged.truncated ? ` Only the first ${paged.inspectedPages} of ${paged.totalPages} pages were inspected, or the text limit was reached. Split this PDF into smaller files to index the rest.` : '';
  return `${read}${left}${coverage}`.trim();
}

/**
 * The text and chunks of a document that has been read. A PDF is chunked page by page so every chunk knows its page, and a scanned PDF (pictures
 * of pages, no text layer) has its pages read from the pictures when a vision model is loaded; without one the person is told what to do.
 * A FASB standard or a tax source is recognised from the first pages and marked, so it overrules textbooks whatever it is called.
 */
type ReadChunkArgs = { fileName: string; filePath: string; attachment: { uri?: string; textContent?: string } | null | undefined; onProgress?: (p: IndexProgress) => void; gate?: () => Promise<boolean>; sharedNote?: boolean; readMixedScans?: boolean; requireComplete?:boolean; privateSource?:boolean;projectId?:string };
function validateCoverage(args:ReadChunkArgs,paged:import('./pageChunks').PagedResult|null,text:string){
  if(args.requireComplete&&(paged?.truncated||paged?.skipped||(!paged&&text.length>=3_000_000)))throw new Error('The replacement could not be read completely. The original remains unchanged. Split the source or enable scanned-page reading.');
}
async function readAndChunk(args:ReadChunkArgs) {
  const { fileName, filePath, attachment, onProgress, gate } = args;
  const isPdf = fileName.toLowerCase().endsWith('.pdf');
  const hasText = !!attachment?.textContent;
  if (!hasText && !isPdf) throw new Error('Could not extract text from document');
  const source = { uri: attachment?.uri ?? filePath, textContent: attachment?.textContent ?? '' };
  onProgress?.({ stage: 'chunking', message: 'Splitting into chunks…' });
  // Anything that is not a PDF (or a PDF the phone cannot read by page) is chunked from the whole text.
  const checkpoint=isPdf&&args.projectId&&!args.privateSource?await openOcrCheckpoint(args.projectId,source.uri||filePath):undefined;
  const paged = isPdf ? await pagedChunksWithScans(source.uri || filePath, { checkpoint,gate, readMixedScans: args.readMixedScans, onPage: (page,total) => onProgress?.({stage:'extracting', message:`Reading page ${page} of ${total}`}), onOcr: (page, done) => onProgress?.({ stage: 'extracting', message: `Reading scanned page ${page} from its picture (${done} so far)…` }) }) : null;
  if(isPdf&&!paged&&!hasText)throw new Error('No PDF text is available. Load a compatible vision model and add the same PDF again to continue scanned-page reading.');
  validateCoverage(args,paged,source.textContent);
  // Marked only once the document is really read (a stopped scan leaves no mark behind). A scan is recognised from its first pages.
  const head = paged?.ocrPages.length ? paged.chunks.slice(0, 12).map((c) => c.content).join('\n') : source.textContent;
  if(!args.privateSource){noteIfStandard(fileName, head);noteTaxSource(fileName, head);}
  // Conversion (clean text, web pages and tables as Markdown), then segmentation along the document's own structure. What was changed is said in the note.
  const converted = paged ? null : convertForIndexing(fileName, source.textContent);
  const chunks = paged ? paged.chunks : chunkConverted(converted!.text, args.sharedNote);
  const convNote = converted?.notes.length ? `Converted: ${converted.notes.join('; ')}.` : '';
  return { source, chunks, note: [scanNote(paged), convNote].filter(Boolean).join(' '), finishCheckpoint: completedCheckpoint(paged, checkpoint) };
}

/** Segments along the document's own structure when it has one; otherwise the plain chunker. */
function chunkConverted(text:string, sharedNote?:boolean){
  return structureAwareChunks(text) ?? chunkDocument(text, sharedNote ? { minChunkLength: 1 } : undefined);
}

function completedCheckpoint(paged:import('./pageChunks').PagedResult|null,checkpoint:Awaited<ReturnType<typeof openOcrCheckpoint>>){
  return paged&&!paged.truncated&&!paged.skipped?checkpoint?.clear:undefined;
}

/** Passages embedded, and saved, per step. */
const EMBED_SLICE = 32;
type EmbedOptions = {onProgress?: (p: IndexProgress) => void; shouldContinue?: () => Promise<boolean>};

class RagService {
  async ensureReady(): Promise<void> {
    await ragDatabase.ensureReady();
  }

  async indexDocument(params: IndexDocumentParams): Promise<number> {
    this.indexing.set(params.projectId, (this.indexing.get(params.projectId) ?? 0) + 1);
    try { return await (params.replacesDocId===undefined?this.indexDocumentNow(params):this.queueReplacement(params)); } finally {
      const left = (this.indexing.get(params.projectId) ?? 1) - 1;
      if (left <= 0) this.indexing.delete(params.projectId); else this.indexing.set(params.projectId, left);
    }
  }

  private queueReplacement(params:IndexDocumentParams):Promise<number>{
    const task=params.replacesDocId===undefined?indexProtectedFile:replaceIndexedFile;
    const run=this.embedChain.then(()=>task(params,{read:readAndChunk,cleanup:removeOwnCopy}));
    this.embedChain=run.catch(()=>undefined);
    return run;
  }

  private async indexDocumentNow(params: IndexDocumentParams): Promise<number> {
    const { projectId, filePath, fileName, fileSize, onProgress } = params;
    if(isProtectedProject(projectId))return this.queueReplacement(params);
    await this.ensureReady();

    // Prevent duplicate indexing of the same file
    const existing = ragDatabase.getDocumentsByProject(projectId);
    if (!params.replaceExisting && existing.some(d => d.path === filePath || d.name === fileName)) {
      throw new Error(`Document "${fileName}" is already in the knowledge base`);
    }

    onProgress?.({ stage: 'extracting', message: `Extracting text from ${fileName}…` });
    // Extract full document text for RAG — don't truncate based on context window
    // A whole textbook is about 1.5 to 3 million characters; the old 500,000 cut most of one off.
    const RAG_MAX_CHARS = 3_000_000;
    const attachment = await documentService.processDocumentFromPath(filePath, fileName, RAG_MAX_CHARS);
    const { source, chunks, note,finishCheckpoint } = await readAndChunk({ projectId,fileName, filePath, attachment, onProgress, gate: params.gate, sharedNote: params.sharedNote, readMixedScans: params.readMixedScans }).catch(async (e: unknown) => {
      // Stopped part-way: nothing is added, and the copies made for it are removed (a protected project's plaintext copy included).
      if (attachment?.uri && attachment.uri !== filePath) await removeOwnCopy(attachment.uri);
      throw e;
    });
    if (params.gate && !(await params.gate())) {
      if (source.uri !== filePath) await removeOwnCopy(source.uri);
      throw new IndexStopped();
    }
    if (chunks.length === 0) {
      if(source.uri!==filePath)await removeOwnCopy(source.uri);
      throw new Error('Document produced no indexable content');
    }

    if(isProtectedProject(projectId)){
      await removeOwnCopy(source.uri);await removeOwnCopy(filePath);
      throw new Error('Project protection changed during indexing. Add the document again after unlocking.');
    }

    // The same content under another name is not indexed twice (no second copy, no second set of embeddings).
    const hash = contentHash(chunks.map((c) => c.content).join('\n'));
    const twin = ragDatabase.findNameByHash(projectId, hash);
    if (twin && !params.replaceExisting) {
      if (source.uri && source.uri !== filePath) await removeOwnCopy(source.uri);
      throw new Error(`Document "${fileName}" has the same content as "${twin}", which is already in the knowledge base`);
    }
    onProgress?.({ stage: 'indexing', message: 'Indexing chunks…' });
    // The extractor saves a durable local copy. Index that path rather than a
    // picker/cache path that can disappear before the next backup.
    const docId = ragDatabase.insertDocument({ projectId, name: fileName, path: source.uri || filePath, size: fileSize, contentHash: hash });
    const rowIds = ragDatabase.insertChunks(docId, chunks);

    onProgress?.({ stage: 'embedding', message: 'Generating embeddings…' });
    try {
      await embeddingService.load();
      const done = await this.embedInSlices(docId, chunks.map((c, i) => ({ id: rowIds[i], content: c.content })), {onProgress, shouldContinue: params.gate});
      logger.log(`[RAG] Generated ${done} embeddings for ${fileName}`);
    } catch (err) {
      // A document with zero embeddings is invisible to semantic search and never
      // auto-backfilled — a permanent dead entry. Roll back the just-inserted doc + chunks
      // and surface the failure so the KB screen reports it, rather than swallowing it.
      logger.error('[RAG] Embedding generation failed — rolling back index:', err);
      ragDatabase.deleteDocument(docId);
      if (source.uri !== filePath) await removeOwnCopy(source.uri);
      throw err instanceof Error ? err : new Error('Embedding generation failed');
    }

    await finishCheckpoint?.().catch(()=>undefined);
    onProgress?.({ stage: 'done', message: note ? `Done. ${note}` : 'Done' });
    logger.log(`[RAG] Indexed ${fileName}: ${chunks.length} chunks`);
    return docId;
  }

  /**
   * Embeds passages a slice at a time and saves each slice as soon as it is made, so an indexing that is cut off (the app closed, the phone out of
   * memory) keeps what it finished and the next run does only the rest. One embedding runs at a time: the engine is not safe to call twice at once.
   */
  private embedChain: Promise<unknown> = Promise.resolve();
  /** Projects with an indexDocument running: their half-indexed passages are not "interrupted work" and are left to it. */
  private indexing = new Map<string, number>();

  /** Embedding runs one batch at a time across the whole app (indexing, finishing an interrupted library): the engine must not be called twice at once. */
  private embedInSlices(docId: number, chunks: { id: number; content: string }[], options: EmbedOptions = {}): Promise<number> {
    const run = this.embedChain.then(() => this.embedSlices(docId, chunks, options));
    this.embedChain = run.catch(() => undefined);
    return run;
  }

  private async embedSlices(docId: number, chunks: { id: number; content: string }[], options: EmbedOptions = {}): Promise<number> {
    const {onProgress, shouldContinue}=options;
    let done = 0;
    for (let at = 0; at < chunks.length; at += EMBED_SLICE) {
      if (shouldContinue && !(await shouldContinue())) throw new IndexStopped();
      const slice = chunks.slice(at, at + EMBED_SLICE);
      const embeddings = await embeddingService.embedBatch(slice.map((c) => c.content));
      if (shouldContinue && !(await shouldContinue())) throw new IndexStopped();
      if (embeddings.length !== slice.length || embeddings.some(e => !e?.length || e.some(v => !Number.isFinite(v)))) throw new Error('Embedding model returned an incomplete or invalid batch.');
      ragDatabase.insertEmbeddingsBatch(slice.map((c, i) => ({ chunkRowid: c.id, docId, embedding: embeddings[i] })));
      done += slice.length;
      if (chunks.length > EMBED_SLICE) onProgress?.({ stage: 'embedding', message: `Embedding passages: ${done} of ${chunks.length}` });
    }
    return done;
  }

  private resuming = new Set<string>();

  /**
   * Finishes the embedding of passages whose indexing was cut off, without waiting for the person to ask. One run per project at a time, and never
   * while a chat reply is being written (the reply goes first; it is tried again the next time the library is opened). Returns how many passages it embedded.
   */
  async resumeIndexing(projectId: string): Promise<number> {
    if (this.resuming.has(projectId) || (this.indexing.get(projectId) ?? 0) > 0) return 0;
    try { if (require('../llm').llmService.isCurrentlyGenerating()) return 0; } catch (skippedError) { /* no engine to ask: carry on */ logIgnored('index.ts line 228')(skippedError); }
    this.resuming.add(projectId);
    try { return await this.backfillEmbeddings(projectId); } finally { this.resuming.delete(projectId); }
  }

  async backfillEmbeddings(projectId: string): Promise<number> {
    await this.ensureReady();
    const docs = ragDatabase.getDocumentsByProject(projectId);
    let total = 0;

    for (const doc of docs) {
      // Only the passages still without an embedding: a document whose indexing was cut off carries on where it stopped.
      const missing = ragDatabase.getUnembeddedChunks(doc.id);
      if (missing.length === 0) continue;

      try {
        await embeddingService.load();
        const count = await this.embedInSlices(doc.id, missing);
        total += count;
        logger.log(`[RAG] Backfilled ${count} embeddings for ${doc.name}`);
      } catch (err) {
        logger.error(`[RAG] Backfill failed for ${doc.name}:`, err);
      }
    }

    return total;
  }

  /** Full text of one project document, in order (works for protected and ordinary projects). */
  async readDocumentText(projectId: string, docId: number): Promise<string> {
    if (isVaultDocId(docId)) {
      if (protectedVault.ownerOf(docId) !== projectId) throw new Error('Document is unavailable in this project.');
      return protectedVault.readText(projectId,docId);
    }
    await this.ensureReady();
    // A plain-text document (e.g. a note written in Atlas) keeps its exact text in the app's own copy.
    const doc = ragDatabase.getDocumentById(docId);
    if (!doc || doc.project_id !== projectId || isProtectedProject(projectId)) throw new Error('Document is unavailable in this project.');
    if (doc.path?.startsWith(`${RNFS.DocumentDirectoryPath}/`) && /\.(md|txt)$/i.test(doc.path)) {
      const text = await RNFS.readFile(doc.path, 'utf8').catch(() => null);
      if (isProtectedProject(projectId)) throw new Error('Document is unavailable in this project.');
      if (text !== null) return text;
    }
    return ragDatabase.getChunksByDocument(docId).map(c => c.content).join('\n');
  }

  /**
   * Creates or updates a named text document in the project's knowledge base, shared by every
   * chat in the project (e.g. "Current Progress"). `append` adds to the end of the current text.
   * A protected project's note goes straight into its encrypted vault: no plain file is written.
   */
  private noteWrites = new Map<string, Promise<number>>();
  async saveProjectNote(params: ProjectNoteTarget & { projectId: string; text: string; mode?: 'replace' | 'append'; expectedText?: string }): Promise<number> {
    const previous = this.noteWrites.get(params.projectId);
    const run = Promise.resolve(previous).catch(() => undefined).then(() => this.saveProjectNoteNow(params));
    this.noteWrites.set(params.projectId, run);
    try { return await run; } finally {
      if (this.noteWrites.get(params.projectId) === run) this.noteWrites.delete(params.projectId);
    }
  }

  private async saveProjectNoteNow(params: ProjectNoteTarget & { projectId: string; text: string; mode?: 'replace' | 'append'; expectedText?: string }): Promise<number> {
    const { projectId, mode = 'replace' } = params;
    const name = params.name.trim().replace(/[\\/]/g, '_').slice(0, 80);
    if (!name) throw new Error('The document needs a name.');
    if (!params.text.trim()) throw new Error('The document text is empty.');
    const docs = await this.getDocumentsByProject(projectId);
    const existing = projectNoteTarget(docs, { ...params, name });
    if (params.replacesDocId !== undefined && params.expectedText !== undefined) {
      const current = await this.readDocumentText(projectId, params.replacesDocId);
      if (current !== params.expectedText) throw new Error('This document changed since you opened it. Reopen it before saving.');
    }
    const before = existing && mode === 'append' ? await this.readDocumentText(projectId, existing.id) : '';
    const text = before ? `${before.trimEnd()}\n\n${params.text.trim()}` : params.text.trim();
    let id: number;
    if (isProtectedProject(projectId)) {
      if (!protectedVault.isOpen(projectId)) throw new Error('Unlock this project to change its documents.');
      const chunks = chunkDocument(text, { minChunkLength: 1 });
      if (!chunks.length) throw new Error('Document produced no indexable content');
      await embeddingService.load();
      const embeddings = await embeddingService.embedBatch(chunks.map(c => c.content));
      id = await protectedVault.addDocument(projectId, {
        name, path: `atlas-note:${name}`, size: text.length, text,
        chunks: chunks.map((c, i) => ({ content: c.content, position: c.position, embedding: embeddings[i] })),
      });
    } else {
      // Indexing keeps its own durable copy; the temporary file is removed afterwards.
      const tmp = `${RNFS.CachesDirectoryPath}/${localUniqueId('atlas-note')}.md`;
      await RNFS.writeFile(tmp, text, 'utf8');
      try {
        id = await this.indexDocument({ projectId, filePath: tmp, fileName: projectNoteFileName(name), fileSize: text.length, replaceExisting: true, sharedNote: true });
      } finally { await RNFS.unlink(tmp).catch(() => undefined); }
    }
    // Remove the previous version only once the new one is stored (also the old name after a rename).
    if (existing) await this.deleteDocument(existing.id);
    if (params.replacesDocId !== undefined && params.replacesDocId !== existing?.id && params.replacesDocId !== id) {
      await this.deleteDocument(params.replacesDocId);
    }
    return id;
  }

  async deleteDocument(docId: number): Promise<void> {
    if (isVaultDocId(docId)) {
      const gone = await protectedVault.remove(docId);
      await removeAppOwnedCopy(gone?.path);
      return;
    }
    await this.ensureReady();
    const doc = ragDatabase.getDocumentById(docId);
    ragDatabase.deleteDocument(docId);
    if (doc) await removeAppOwnedCopy(doc.path);
  }

  /** Protected projects list their documents only while unlocked. */
  async getDocumentsByProject(projectId: string) {
    if (isProtectedProject(projectId)) return protectedVault.list(projectId);
    await this.ensureReady();
    return ragDatabase.getDocumentsByProject(projectId);
  }

  /** A project document read by name (the same name rules as saveProjectNote): its id and full text, or undefined when there is none. */
  async readProjectNote(projectId: string, name: string): Promise<{ id: number; text: string } | undefined> {
    const doc = projectNoteTarget(await this.getDocumentsByProject(projectId), { name });
    return doc ? { id: doc.id, text: await this.readDocumentText(projectId, doc.id) } : undefined;
  }

  /**
   * The documents a project can use: its own and those of the folders around it. For writing lessons, questions and checks; the list of what
   * is in the project itself stays getDocumentsByProject. Each carries `fromFolder` when it belongs to a folder around the project.
   */
  async getDocumentsInScope(projectId: string) {
    type Doc = Awaited<ReturnType<RagService['getDocumentsByProject']>>[number] & { fromFolder?: string };
    const out: Doc[] = [];
    for (const id of scopeOf(projectId)) {
      for (const d of await this.getDocumentsByProject(id)) out.push(id === projectId ? d : { ...d, fromFolder: id });
    }
    return out;
  }

  /** How big a project's library is on this phone: passages per document and the space they and their search data take. Null for a protected project. */
  async libraryStats(projectId: string) {
    await this.ensureReady();
    return isProtectedProject(projectId) ? null : ragDatabase.getLibraryStats(projectId);
  }

  async getDocumentChunks(docId: number): Promise<{ content: string; position: number }[]> {
    await this.ensureReady();
    return ragDatabase.getChunksByDocument(docId);
  }

  async restoreProjectDocuments(projectIds: string[], files: {
    projectId: string; name: string; path: string; size: number; enabled: boolean;
    createdAt: string; chunks: { content: string; position: number }[];
  }[]): Promise<void> {
    await this.ensureReady();
    ragDatabase.restoreProjectDocuments(projectIds, files);
  }

  async appendProjectDocuments(files: {
    projectId: string; name: string; path: string; size: number; enabled: boolean;
    createdAt: string; chunks: { content: string; position: number }[];
  }[]): Promise<void> {
    await this.ensureReady();
    ragDatabase.appendProjectDocuments(files);
  }

  async toggleDocument(docId: number, enabled: boolean): Promise<void> {
    if (isVaultDocId(docId)) { await protectedVault.setEnabled(docId, enabled); return; }
    await this.ensureReady();
    ragDatabase.toggleEnabled(docId, enabled);
  }

  /** `options` is a context length in characters (an old way of calling it), or { contextLength, topK } to fetch more passages than the default five. */
  async searchProject(projectId: string, query: string, options?: number | { contextLength?: number; topK?: number; include?: (docName: string) => boolean }) {
    await this.ensureReady();
    const { contextLength, topK, include } = typeof options === 'number' ? { contextLength: options, topK: undefined, include: undefined } : (options ?? {});
    if (contextLength) {
      return retrievalService.searchWithBudget({ projectId, query, contextLength, topK });
    }
    return retrievalService.search(projectId, query, { topK, include });
  }

  async deleteProjectDocuments(projectId: string): Promise<void> {
    await clearOcrCheckpoints(projectId);
    await this.ensureReady();
    if (isProtectedProject(projectId)) {
      const useProjectStore = require('../../stores/storeRefs').projectStoreRef();
      const { unlockedProjectPin } = require('../../stores/protectionState');
      const verifier: string | undefined = useProjectStore.getState().getProject(projectId)?.pinVerifier;
      for (const doc of protectedVault.list(projectId)) await removeAppOwnedCopy(doc.path);
      await protectedVault.destroy(projectId, unlockedProjectPin(projectId), verifier);
    }
    const docs = ragDatabase.getDocumentsByProject(projectId);
    ragDatabase.deleteDocumentsByProject(projectId);
    for (const doc of docs) await removeAppOwnedCopy(doc.path);
  }

  /** Moves a project's rag.db documents into encrypted form (protecting a project that has some). */
  async exportProjectDocuments(projectId: string): Promise<VaultDoc[]> {
    await this.ensureReady();
    return ragDatabase.getDocumentsByProject(projectId).map(d => {
      const chunks = ragDatabase.getChunksByDocument(d.id);
      const vectors = new Map(ragDatabase.getEmbeddingsByDocument(d.id).map(e => [e.chunk_rowid, e.embedding]));
      return {
        id: newVaultDocId(), name: d.name, path: d.path, size: d.size, createdAt: d.created_at, enabled: d.enabled,
        chunks: chunks.map(c => ({ content: c.content, position: c.position, embedding: vectors.get(c.id) ?? [] })),
      };
    });
  }

  /** Erases a project's plain rag.db copies once the encrypted copy is safely written. */
  async eraseProjectDocumentsFromIndex(projectId: string): Promise<void> {
    await clearOcrCheckpoints(projectId);
    await this.ensureReady();
    const docs = ragDatabase.getDocumentsByProject(projectId);
    ragDatabase.deleteDocumentsByProject(projectId);
    for (const doc of docs) await removeOwnCopy(doc.path);
  }

  /** The reverse: puts decrypted documents back into rag.db (removing protection). */
  async importProjectDocuments(projectId: string, docs: VaultDoc[]): Promise<void> {
    await this.ensureReady();
    ragDatabase.deleteDocumentsByProject(projectId);
    for (const d of docs) {
      const id = ragDatabase.insertDocument({ projectId, name: d.name, path: d.path, size: d.size });
      const rows = ragDatabase.insertChunks(id, d.chunks.map(c => ({ content: c.content, position: c.position })) as any);
      const withVectors = rows.flatMap((rowId, i) => (d.chunks[i].embedding.length ? [{ chunkRowid: rowId, docId: id, embedding: d.chunks[i].embedding }] : []));
      if (withVectors.length) ragDatabase.insertEmbeddingsBatch(withVectors);
      if (!d.enabled) ragDatabase.toggleEnabled(id, false);
    }
  }
}

export const ragService = new RagService();

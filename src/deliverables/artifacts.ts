/* eslint-disable max-params, complexity, no-control-regex -- pure edit helpers take explicit fields plus a deterministic time; the stored-artifact parser validates every kind in one guarded pass; control characters are stripped from user text. */
/**
 * Live editable artifacts: docs, sheets, slides and dashboards with immutable edits, undo/redo history and a
 * validated local persistence adapter. Pure model work so it can be tested without a device.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export type ArtifactKind = 'doc' | 'sheet' | 'slides' | 'dashboard';
export interface ArtifactBase {
  id: string;
  title: string;
  kind: ArtifactKind;
  createdAt: number;
  updatedAt: number;
  revision: number;
}

export type DocBlockStyle = 'paragraph' | 'heading' | 'code' | 'quote';
export interface DocBlock { id: string; text: string; style: DocBlockStyle }
export interface DocArtifact extends ArtifactBase { kind: 'doc'; blocks: DocBlock[] }
export interface SheetArtifact extends ArtifactBase { kind: 'sheet'; rows: string[][] }
export interface SlideItem { id: string; title: string; bullets: string[] }
export interface SlidesArtifact extends ArtifactBase { kind: 'slides'; slides: SlideItem[] }
export interface DashboardMetric { id: string; label: string; value: string; unit?: string }
export interface DashboardArtifact extends ArtifactBase { kind: 'dashboard'; metrics: DashboardMetric[] }
export type Artifact = DocArtifact | SheetArtifact | SlidesArtifact | DashboardArtifact;

export const ARTIFACT_LIMITS = { maxTitle: 160, maxBlocks: 400, maxBlockText: 20_000, maxSheetRows: 500, maxSheetCols: 50, maxSlides: 200, maxBullets: 40, maxMetrics: 100, maxStored: 200, historyLimit: 50 };
export const ARTIFACT_STORAGE_KEY = 'atlas-live-artifacts-v1';

let idCounter = 0;
function newId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}`;
}

const clean = (value: unknown, fallback = ''): string => (typeof value === 'string' ? value : fallback).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').slice(0, ARTIFACT_LIMITS.maxBlockText);

function baseFields(title: string, options: { now: number; id?: string; prefix: string }) {
  return {
    id: options.id?.trim() || newId(options.prefix),
    title: clean(title || 'Untitled', 'Untitled').trim().slice(0, ARTIFACT_LIMITS.maxTitle) || 'Untitled',
    createdAt: options.now, updatedAt: options.now, revision: 1,
  };
}

export function createArtifact(kind: ArtifactKind, title = 'Untitled', options: { now?: number; id?: string } = {}): Artifact {
  const now = options.now ?? Date.now();
  const b = baseFields(title, { now, id: options.id, prefix: kind });
  if (kind === 'sheet') return { ...b, kind: 'sheet', rows: [['', ''], ['', '']] };
  if (kind === 'slides') return { ...b, kind: 'slides', slides: [{ id: newId('slide'), title: clean(title === 'Untitled' ? 'Slide 1' : title), bullets: [] }] };
  if (kind === 'dashboard') return { ...b, kind: 'dashboard', metrics: [{ id: newId('metric'), label: 'Metric 1', value: '0' }] };
  return { ...b, kind: 'doc', blocks: [{ id: newId('block'), style: 'paragraph', text: '' }] };
}

function nextRevision(artifact: Artifact, now: number): { updatedAt: number; revision: number } {
  return { updatedAt: Math.max(now, artifact.updatedAt), revision: artifact.revision + 1 };
}

export function setArtifactTitle(artifact: Artifact, title: string, now = Date.now()): Artifact {
  const nextTitle = clean(title).trim().slice(0, ARTIFACT_LIMITS.maxTitle);
  if (nextTitle === artifact.title) return artifact;
  return { ...artifact, title: nextTitle || 'Untitled', ...nextRevision(artifact, now) };
}

export function setDocBlockText(artifact: DocArtifact, blockId: string, text: string, now = Date.now()): DocArtifact {
  if (!artifact.blocks.some((block) => block.id === blockId)) return artifact;
  return { ...artifact, blocks: artifact.blocks.map((block) => block.id === blockId ? { ...block, text: clean(text) } : block), ...nextRevision(artifact, now) };
}

export function setDocBlockStyle(artifact: DocArtifact, blockId: string, style: DocBlockStyle, now = Date.now()): DocArtifact {
  if (!artifact.blocks.some((block) => block.id === blockId)) return artifact;
  return { ...artifact, blocks: artifact.blocks.map((block) => block.id === blockId ? { ...block, style } : block), ...nextRevision(artifact, now) };
}

export function addDocBlock(artifact: DocArtifact, style: DocBlockStyle = 'paragraph', text = '', now = Date.now()): DocArtifact {
  if (artifact.blocks.length >= ARTIFACT_LIMITS.maxBlocks) return artifact;
  return { ...artifact, blocks: [...artifact.blocks, { id: newId('block'), style, text: clean(text) }], ...nextRevision(artifact, now) };
}

export function removeDocBlock(artifact: DocArtifact, blockId: string, now = Date.now()): DocArtifact {
  if (!artifact.blocks.some((block) => block.id === blockId)) return artifact;
  const blocks = artifact.blocks.filter((block) => block.id !== blockId);
  return { ...artifact, blocks: blocks.length ? blocks : [{ id: newId('block'), style: 'paragraph', text: '' }], ...nextRevision(artifact, now) };
}

function normalizeGrid(rows: string[][]): string[][] {
  return rows.slice(0, ARTIFACT_LIMITS.maxSheetRows).map((row) => row.slice(0, ARTIFACT_LIMITS.maxSheetCols).map((cell) => clean(cell, '').slice(0, 2000)));
}

export function setSheetCell(artifact: SheetArtifact, row: number, col: number, value: string | number, now = Date.now()): SheetArtifact {
  if (!Number.isInteger(row) || !Number.isInteger(col) || row < 0 || col < 0 || row >= ARTIFACT_LIMITS.maxSheetRows || col >= ARTIFACT_LIMITS.maxSheetCols) return artifact;
  const rows = artifact.rows.map((existing) => [...existing]);
  while (rows.length <= row) rows.push([]);
  const nextRow = rows[row];
  while (nextRow.length <= col) nextRow.push('');
  const nextValue = clean(String(value)).slice(0, 2000);
  if (nextRow[col] === nextValue) return artifact;
  nextRow[col] = nextValue;
  return { ...artifact, rows: normalizeGrid(rows), ...nextRevision(artifact, now) };
}

export function addSheetRow(artifact: SheetArtifact, now = Date.now()): SheetArtifact {
  if (artifact.rows.length >= ARTIFACT_LIMITS.maxSheetRows) return artifact;
  const width = Math.max(1, ...artifact.rows.map((row) => row.length));
  return { ...artifact, rows: [...artifact.rows.map((row) => [...row]), Array.from({ length: width }, () => '')], ...nextRevision(artifact, now) };
}

export function addSlide(artifact: SlidesArtifact, now = Date.now()): SlidesArtifact {
  if (artifact.slides.length >= ARTIFACT_LIMITS.maxSlides) return artifact;
  return { ...artifact, slides: [...artifact.slides, { id: newId('slide'), title: `Slide ${artifact.slides.length + 1}`, bullets: [] }], ...nextRevision(artifact, now) };
}

export function updateSlide(artifact: SlidesArtifact, slideId: string, patch: { title?: string; bullets?: string[] }, now = Date.now()): SlidesArtifact {
  if (!artifact.slides.some((slide) => slide.id === slideId)) return artifact;
  return {
    ...artifact,
    slides: artifact.slides.map((slide) => slide.id === slideId ? {
      ...slide,
      ...(patch.title !== undefined ? { title: clean(patch.title).slice(0, 300) } : {}),
      ...(patch.bullets !== undefined ? { bullets: patch.bullets.slice(0, ARTIFACT_LIMITS.maxBullets).map((line) => clean(line).slice(0, 1000)).filter(Boolean) } : {}),
    } : slide),
    ...nextRevision(artifact, now),
  };
}

export function removeSlide(artifact: SlidesArtifact, slideId: string, now = Date.now()): SlidesArtifact {
  if (!artifact.slides.some((slide) => slide.id === slideId)) return artifact;
  const slides = artifact.slides.filter((slide) => slide.id !== slideId);
  return { ...artifact, slides: slides.length ? slides : [{ id: newId('slide'), title: 'Slide 1', bullets: [] }], ...nextRevision(artifact, now) };
}

export function addMetric(artifact: DashboardArtifact, now = Date.now()): DashboardArtifact {
  if (artifact.metrics.length >= ARTIFACT_LIMITS.maxMetrics) return artifact;
  return { ...artifact, metrics: [...artifact.metrics, { id: newId('metric'), label: `Metric ${artifact.metrics.length + 1}`, value: '0' }], ...nextRevision(artifact, now) };
}

export function updateMetric(artifact: DashboardArtifact, metricId: string, patch: { label?: string; value?: string; unit?: string }, now = Date.now()): DashboardArtifact {
  if (!artifact.metrics.some((metric) => metric.id === metricId)) return artifact;
  return {
    ...artifact,
    metrics: artifact.metrics.map((metric) => metric.id === metricId ? {
      ...metric,
      ...(patch.label !== undefined ? { label: clean(patch.label).slice(0, 120) } : {}),
      ...(patch.value !== undefined ? { value: clean(patch.value).slice(0, 120) } : {}),
      ...(patch.unit !== undefined ? { unit: clean(patch.unit).slice(0, 24) } : {}),
    } : metric),
    ...nextRevision(artifact, now),
  };
}

export function removeMetric(artifact: DashboardArtifact, metricId: string, now = Date.now()): DashboardArtifact {
  if (!artifact.metrics.some((metric) => metric.id === metricId)) return artifact;
  const metrics = artifact.metrics.filter((metric) => metric.id !== metricId);
  return { ...artifact, metrics: metrics.length ? metrics : [{ id: newId('metric'), label: 'Metric 1', value: '0' }], ...nextRevision(artifact, now) };
}

/** Undo/redo history with a bounded past stack. Every edit is a new object; history entries are immutable. */
export interface ArtifactHistoryState { present: Artifact; past: Artifact[]; future: Artifact[] }
export function createArtifactHistory(artifact: Artifact): ArtifactHistoryState { return { present: artifact, past: [], future: [] }; }
export function commitArtifactHistory(state: ArtifactHistoryState, next: Artifact, limit = ARTIFACT_LIMITS.historyLimit): ArtifactHistoryState {
  if (next === state.present) return state;
  const past = [...state.past, state.present].slice(-Math.max(1, limit));
  return { present: next, past, future: [] };
}
export function undoArtifactHistory(state: ArtifactHistoryState): ArtifactHistoryState {
  if (!state.past.length) return state;
  const present = state.past[state.past.length - 1];
  return { present, past: state.past.slice(0, -1), future: [state.present, ...state.future] };
}
export function redoArtifactHistory(state: ArtifactHistoryState): ArtifactHistoryState {
  if (!state.future.length) return state;
  const [present, ...future] = state.future;
  return { present, past: [...state.past, state.present], future };
}
export const canUndoArtifact = (state: ArtifactHistoryState): boolean => state.past.length > 0;
export const canRedoArtifact = (state: ArtifactHistoryState): boolean => state.future.length > 0;

export interface ArtifactStorage {
  load(): Promise<Artifact[]>;
  save(artifacts: Artifact[]): Promise<void>;
}
export interface KeyValueStorage { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> }

function validTime(value: unknown): value is number { return typeof value === 'number' && Number.isFinite(value) && value >= 0; }
function validId(value: unknown): value is string { return typeof value === 'string' && value.trim().length > 0 && value.length <= 120; }

/** Accepts only well-formed artifacts; drops corrupt rows instead of crashing the editor. */
export function parseArtifactList(raw: unknown): Artifact[] {
  try {
    const source = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const list = Array.isArray(source) ? source : (source && typeof source === 'object' && Array.isArray((source as { artifacts?: unknown }).artifacts) ? (source as { artifacts: unknown[] }).artifacts : []);
    const out: Artifact[] = [];
    const ids = new Set<string>();
    for (const item of list.slice(0, ARTIFACT_LIMITS.maxStored)) {
      const a = item as Partial<Artifact> & Record<string, unknown>;
      if (!a || typeof a !== 'object' || !validId(a.id) || ids.has(a.id) || typeof a.title !== 'string' || !validTime(a.createdAt) || !validTime(a.updatedAt) || typeof a.revision !== 'number' || !Number.isFinite(a.revision)) continue;
      if (a.kind === 'doc' && Array.isArray(a.blocks)) {
        const blocks: DocBlock[] = a.blocks.filter((b): b is DocBlock => !!b && typeof b.id === 'string' && typeof b.text === 'string' && (b.style === 'paragraph' || b.style === 'heading' || b.style === 'code' || b.style === 'quote')).slice(0, ARTIFACT_LIMITS.maxBlocks).map((b) => ({ id: b.id, text: clean(b.text), style: b.style }));
        if (!blocks.length) blocks.push({ id: newId('block'), style: 'paragraph', text: '' });
        ids.add(a.id); out.push({ ...(a as ArtifactBase), kind: 'doc', title: clean(a.title).slice(0, ARTIFACT_LIMITS.maxTitle) || 'Untitled', blocks });
      } else if (a.kind === 'sheet' && Array.isArray(a.rows)) {
        const rows = normalizeGrid(a.rows.filter((r): r is string[] => Array.isArray(r)).map((r) => r.map((c) => typeof c === 'string' ? c : String(c ?? ''))));
        ids.add(a.id); out.push({ ...(a as ArtifactBase), kind: 'sheet', title: clean(a.title).slice(0, ARTIFACT_LIMITS.maxTitle) || 'Untitled', rows: rows.length ? rows : [['', '']] });
      } else if (a.kind === 'slides' && Array.isArray(a.slides)) {
        const slides: SlideItem[] = a.slides.filter((s): s is SlideItem => !!s && typeof s.id === 'string' && typeof s.title === 'string' && Array.isArray(s.bullets)).slice(0, ARTIFACT_LIMITS.maxSlides).map((s) => ({ id: s.id, title: clean(s.title).slice(0, 300), bullets: s.bullets.filter((b): b is string => typeof b === 'string').slice(0, ARTIFACT_LIMITS.maxBullets).map((b) => clean(b).slice(0, 1000)) }));
        if (!slides.length) slides.push({ id: newId('slide'), title: 'Slide 1', bullets: [] });
        ids.add(a.id); out.push({ ...(a as ArtifactBase), kind: 'slides', title: clean(a.title).slice(0, ARTIFACT_LIMITS.maxTitle) || 'Untitled', slides });
      } else if (a.kind === 'dashboard' && Array.isArray(a.metrics)) {
        const metrics: DashboardMetric[] = a.metrics.filter((m): m is DashboardMetric => !!m && typeof m.id === 'string' && typeof m.label === 'string' && typeof m.value === 'string').slice(0, ARTIFACT_LIMITS.maxMetrics).map((m) => ({ id: m.id, label: clean(m.label).slice(0, 120), value: clean(m.value).slice(0, 120), ...(typeof m.unit === 'string' ? { unit: clean(m.unit).slice(0, 24) } : {}) }));
        if (!metrics.length) metrics.push({ id: newId('metric'), label: 'Metric 1', value: '0' });
        ids.add(a.id); out.push({ ...(a as ArtifactBase), kind: 'dashboard', title: clean(a.title).slice(0, ARTIFACT_LIMITS.maxTitle) || 'Untitled', metrics });
      }
    }
    return out;
  } catch { return []; }
}

export function createArtifactStorage(storage: KeyValueStorage = AsyncStorage, key = ARTIFACT_STORAGE_KEY): ArtifactStorage {
  return {
    async load() {
      try { return parseArtifactList(await storage.getItem(key)); } catch { return []; }
    },
    async save(artifacts) {
      const cleanList = parseArtifactList(artifacts).slice(0, ARTIFACT_LIMITS.maxStored);
      await storage.setItem(key, JSON.stringify({ version: 1, artifacts: cleanList }));
    },
  };
}

/** Loads the list, replaces or adds one artifact by id, and saves the list back. */
export async function upsertArtifact(storage: ArtifactStorage, artifact: Artifact): Promise<Artifact[]> {
  const existing = await storage.load();
  const next = existing.some((item) => item.id === artifact.id) ? existing.map((item) => item.id === artifact.id ? artifact : item) : [artifact, ...existing];
  await storage.save(next.slice(0, ARTIFACT_LIMITS.maxStored));
  return next;
}



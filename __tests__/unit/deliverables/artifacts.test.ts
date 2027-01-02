import {
  addDocBlock, addMetric, addSheetRow, addSlide, canRedoArtifact, canUndoArtifact, commitArtifactHistory, createArtifact,
  createArtifactHistory, createArtifactStorage, parseArtifactList, redoArtifactHistory, removeDocBlock, removeMetric,
  removeSlide, setArtifactTitle, setDocBlockStyle, setDocBlockText, setSheetCell, undoArtifactHistory, updateMetric,
  updateSlide, upsertArtifact, ARTIFACT_STORAGE_KEY, type DocArtifact, type SheetArtifact, type SlidesArtifact,
} from '../../../src/deliverables/artifacts';

const NOW = 1_700_000_000_000;

it('creates typed artifacts and edits doc, sheet, slides and dashboard immutably', () => {
  const doc = createArtifact('doc', 'Notes', { now: NOW, id: 'doc-1' }) as DocArtifact;
  expect(doc.kind).toBe('doc');
  expect(doc.blocks).toHaveLength(1);
  const blockId = doc.blocks[0].id;
  const titled = setArtifactTitle(doc, 'My notes', NOW + 1);
  expect(titled.title).toBe('My notes');
  expect(titled.revision).toBe(2);
  expect(doc.title).toBe('Notes');
  const edited = setDocBlockText(titled as DocArtifact, blockId, 'Hello');
  expect(edited.blocks[0].text).toBe('Hello');
  const highlighted = setDocBlockStyle(edited, blockId, 'heading');
  expect(highlighted.blocks[0].style).toBe('heading');
  const added = addDocBlock(highlighted, 'quote', 'Quoted');
  expect(added.blocks).toHaveLength(2);
  expect(removeDocBlock(added, added.blocks[1].id).blocks).toHaveLength(1);
  expect(removeDocBlock(added, 'missing')).toBe(added);
  expect(setDocBlockText(edited, 'missing', 'x')).toBe(edited);
  expect(setArtifactTitle(doc, '   ', NOW).title).toBe('Untitled');

  const sheet = createArtifact('sheet', 'Budget', { now: NOW, id: 'sheet-1' }) as SheetArtifact;
  const filled = setSheetCell(sheet, 2, 3, '42');
  expect(filled.rows[2][3]).toBe('42');
  expect(filled.rows[0]).toHaveLength(2);
  expect(addSheetRow(filled).rows.length).toBe(4);
  expect(setSheetCell(sheet, -1, 0, 'x')).toBe(sheet);
  expect(setSheetCell(sheet, 0, 0, '')).toBe(sheet); // same value

  const slides = createArtifact('slides', 'Deck', { now: NOW, id: 'slides-1' }) as SlidesArtifact;
  const slideId = slides.slides[0].id;
  const updated = updateSlide(slides, slideId, { title: 'Opening', bullets: ['One', 'Two'] });
  expect(updated.slides[0].bullets).toEqual(['One', 'Two']);
  const addedSlide = addSlide(updated);
  expect(addedSlide.slides).toHaveLength(2);
  expect(removeSlide(addedSlide, addedSlide.slides[1].id).slides).toHaveLength(1);
  expect(updateSlide(slides, 'missing', { title: 'x' })).toBe(slides);

  const dash = createArtifact('dashboard', 'KPIs', { now: NOW, id: 'dash-1' });
  if (dash.kind !== 'dashboard') throw new Error('kind');
  const metricId = dash.metrics[0].id;
  const metric = updateMetric(dash, metricId, { label: 'Revenue', value: '100', unit: '€' });
  expect(metric.metrics[0]).toMatchObject({ label: 'Revenue', value: '100', unit: '€' });
  const addedMetric = addMetric(metric);
  expect(addedMetric.metrics).toHaveLength(2);
  expect(removeMetric(addedMetric, addedMetric.metrics[1].id).metrics).toHaveLength(1);
  expect(updateMetric(dash, 'missing', { value: '1' })).toBe(dash);
});

it('maintains bounded undo and redo history', () => {
  const start = createArtifact('doc', 'Start', { now: NOW, id: 'h-1' });
  let history = createArtifactHistory(start);
  expect(canUndoArtifact(history)).toBe(false);
  expect(canRedoArtifact(history)).toBe(false);
  const one = setArtifactTitle(history.present, 'One', NOW + 1);
  const two = setArtifactTitle(one, 'Two', NOW + 2);
  history = commitArtifactHistory(history, one);
  history = commitArtifactHistory(history, two);
  expect(history.present.title).toBe('Two');
  expect(canUndoArtifact(history)).toBe(true);
  history = undoArtifactHistory(history);
  expect(history.present.title).toBe('One');
  expect(canRedoArtifact(history)).toBe(true);
  history = undoArtifactHistory(history);
  expect(history.present.title).toBe('Start');
  history = redoArtifactHistory(history);
  expect(history.present.title).toBe('One');
  // A new edit drops the old redo branch.
  history = commitArtifactHistory(history, setArtifactTitle(history.present, 'New', NOW + 3));
  expect(canRedoArtifact(history)).toBe(false);
  // History limit keeps only the newest entries.
  let limited = createArtifactHistory(start);
  for (let i = 0; i < 5; i += 1) limited = commitArtifactHistory(limited, setArtifactTitle(limited.present, `T${i}`, NOW + 10 + i), 2);
  expect(limited.past.length).toBe(2);
  expect(commitArtifactHistory(limited, limited.present)).toBe(limited);
  expect(undoArtifactHistory(createArtifactHistory(start))).toEqual(createArtifactHistory(start));
});

it('validates stored artifacts, drops corrupt rows, and saves and upserts through the storage adapter', async () => {
  const data: Record<string, string> = {};
  const memory = { getItem: async (key: string) => (key in data ? data[key] : null), setItem: async (key: string, value: string) => { data[key] = value; } };
  const storage = createArtifactStorage(memory);
  await expect(storage.load()).resolves.toEqual([]);
  const doc = createArtifact('doc', 'Saved', { now: NOW, id: 'saved-1' });
  await storage.save([doc]);
  expect(data[ARTIFACT_STORAGE_KEY]).toContain('"version":1');
  expect(await storage.load()).toHaveLength(1);
  const sheet = createArtifact('sheet', 'Grid', { now: NOW, id: 'grid-1' });
  const next = await upsertArtifact(storage, sheet);
  expect(next.map((item) => item.id).sort()).toEqual(['grid-1', 'saved-1']);
  const updated = setArtifactTitle(sheet, 'Grid 2', NOW + 5);
  const merged = await upsertArtifact(storage, updated);
  expect(merged.find((item) => item.id === 'grid-1')?.title).toBe('Grid 2');
  data[ARTIFACT_STORAGE_KEY] = '{bad json';
  await expect(storage.load()).resolves.toEqual([]);
  expect(parseArtifactList({ artifacts: [{ id: 'bad', kind: 'doc' }, doc, { ...sheet, id: 'saved-1' }] }).map((item) => item.id)).toEqual(['saved-1']);
  expect(parseArtifactList(42)).toEqual([]);
});

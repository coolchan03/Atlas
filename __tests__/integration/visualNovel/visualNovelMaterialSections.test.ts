/** Long story materials keep all text, continue with the next section, and restore covered ranges after a relaunch. */
import AsyncStorage from '@react-native-async-storage/async-storage';

const lettersOf = (value: number): string => {
  let n = Math.max(1, value);
  let out = '';
  while (n > 0) {
    out = String.fromCharCode(97 + ((n - 1) % 26)) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
};
const LONG = (() => {
  const sentences: string[] = [];
  while (sentences.join(' ').length < 23920) {
    sentences.push(`Record study${lettersOf(sentences.length + 1)} describes a careful classroom process for this unit.`);
  }
  sentences.push(
    'Botanists classify orchid structures by their distinctive column and pollinia arrangement.',
    'Nectar guides on petals direct visiting insects toward the reproductive center.',
    'Fragrant compounds attract nocturnal moths across long forest distances.',
    'Greenhouse trials confirm that hand pollination raises seed yield for rare orchids.',
    'Zygomorphic flowers support quasarflux pollination through specialized nectar guides.',
  );
  return sentences.join(' ');
})();
const SHORT = 'Photosynthesis happens in the chloroplasts of plant cells. Chlorophyll absorbs light energy from sunlight. Carbon dioxide and water are used to make glucose. Oxygen is released as a waste product.';
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(async () => {
  jest.resetModules();
  await AsyncStorage.clear();
});

it('adds a long material in sections, continues to the last topic, keeps earlier questions stable, and survives a relaunch', async () => {
  const mod = require('../../../src/visualNovel/store') as typeof import('../../../src/visualNovel/store');
  const catalog = require('../../../src/visualNovel/catalog') as typeof import('../../../src/visualNovel/catalog');
  const store = mod.useVisualNovelStore;
  const added = store.getState().addMaterial({ title: 'Long botany', sourceName: 'Pasted notes', text: LONG, license: 'user' });
  expect(added.ok).toBe(true);
  if (!added.ok) return;
  const material = store.getState().materials[0];
  expect(material.text.length).toBeGreaterThan(24000);
  expect(material.text).toContain('quasarflux');
  expect(material.covered).toEqual([{ start: 0, end: material.covered![0].end }]);
  const firstLesson = catalog.lessonById(added.lessonId, store.getState().customLessons);
  expect(firstLesson.questions.length).toBeGreaterThanOrEqual(4);
  expect(firstLesson.questions.length).toBeLessThanOrEqual(5);
  expect(firstLesson.questions.some((question) => question.explanation.includes('quasarflux'))).toBe(false);
  const firstIds = firstLesson.questions.map((question) => question.id);
  const firstCount = firstLesson.questions.length;

  const continued = store.getState().continueMaterial(added.materialId);
  expect(continued.ok).toBe(true);
  if (!continued.ok) return;
  expect(continued.sectionIndex).toBe(1);
  expect(continued.totalSections).toBe(2);
  expect(continued.coverageLabel).toContain('Covered all characters');
  const secondLesson = catalog.lessonById(added.lessonId, store.getState().customLessons);
  expect(secondLesson.questions.length).toBeGreaterThan(firstCount);
  expect(secondLesson.questions.slice(0, firstIds.length).map((question) => question.id)).toEqual(firstIds);
  expect(secondLesson.questions.some((question) => question.explanation.includes('quasarflux'))).toBe(true);
  expect(store.getState().materials[0].covered).toHaveLength(2);
  expect(store.getState().continueMaterial(added.materialId)).toEqual({ ok: false, error: 'All sections of this material are already covered.' });
  expect(store.getState().continueMaterial('missing-material').ok).toBe(false);
  await flush();

  jest.resetModules();
  const reloaded = require('../../../src/visualNovel/store') as typeof import('../../../src/visualNovel/store');
  const reloadedCatalog = require('../../../src/visualNovel/catalog') as typeof import('../../../src/visualNovel/catalog');
  await reloaded.useVisualNovelStore.persist.rehydrate();
  const saved = reloaded.useVisualNovelStore.getState();
  expect(saved.materials).toHaveLength(1);
  expect(saved.materials[0].text).toContain('quasarflux');
  expect(saved.materials[0].covered).toHaveLength(2);
  const restored = reloadedCatalog.lessonById(added.lessonId, saved.customLessons);
  expect(restored.questions).toHaveLength(secondLesson.questions.length);
  expect(restored.questions.some((question) => question.explanation.includes('quasarflux'))).toBe(true);
  expect(saved.materials[0].title).toBe('Long botany');
});

it('migrates an old material saved without section ranges into a covered first section', () => {
  const mod = require('../../../src/visualNovel/store') as typeof import('../../../src/visualNovel/store');
  const migrated = mod.migrateVisualNovelData({
    lessonId: 'material-old',
    materials: [{
      id: 'old', title: 'Old notes', sourceName: 'Pasted notes', text: SHORT, license: 'user', createdAt: 7, lessonId: 'material-old',
    }],
  });
  expect(migrated.materials).toHaveLength(1);
  expect(migrated.materials[0].covered).toEqual([{ start: 0, end: SHORT.length }]);
  expect(migrated.customLessons).toHaveLength(1);
  expect(migrated.lessonId).toBe('material-old');
  expect(migrated.customLessons[0].questions.length).toBeGreaterThanOrEqual(4);
});

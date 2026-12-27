/** Imported story lessons persist, run offline, resume after a relaunch and can be removed safely. */
import AsyncStorage from '@react-native-async-storage/async-storage';

const NOW = Date.UTC(2026, 11, 27, 10, 0, 0);
const TEXT = [
  'Photosynthesis happens in the chloroplasts of plant cells.',
  'Chlorophyll absorbs light energy from sunlight.',
  'Carbon dioxide and water are used to make glucose.',
  'Oxygen is released as a waste product.',
].join(' ');
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const load = () => require('../../../src/visualNovel/store') as typeof import('../../../src/visualNovel/store');
const catalog = () => require('../../../src/visualNovel/catalog') as typeof import('../../../src/visualNovel/catalog');

beforeEach(async () => {
  jest.resetModules();
  await AsyncStorage.clear();
});

it('adds a material, runs an offline imported lesson, and restores it after a relaunch', async () => {
  let mod = load();
  let store = mod.useVisualNovelStore;
  store.getState().selectCharacter('maya');
  store.getState().selectLesson('biology-cells');
  const outcome = store.getState().addMaterial({ sourceName: 'Biology notes.pdf', text: TEXT, license: 'imported' });
  expect(outcome.ok).toBe(true);
  if (!outcome.ok) throw new Error('material was not added');
  const material = store.getState().materials[0];
  expect(material).toMatchObject({ id: outcome.materialId, lessonId: outcome.lessonId, title: 'Biology notes', license: 'imported', sourceName: 'Biology notes.pdf' });
  expect(store.getState().lessonId).toBe(outcome.lessonId);
  const lesson = catalog().lessonById(outcome.lessonId, store.getState().customLessons);
  expect(lesson.id).toBe(outcome.lessonId);
  expect(lesson.questions.length).toBeGreaterThanOrEqual(4);

  store.getState().setDifficulty('standard');
  store.getState().setLength(3);
  store.getState().setSkipStory(true);
  store.getState().start(NOW);
  expect(store.getState().activeSession?.lessonId).toBe(outcome.lessonId);
  expect(store.getState().activeSession?.questionIds).toHaveLength(3);
  expect(store.getState().progress['imported:maya'].sessions).toBe(1);

  for (let i = 0; i < 3; i += 1) {
    const session = store.getState().activeSession!;
    const question = lesson.questions.find((item) => item.id === session.questionIds[session.index])!;
    store.getState().answer(question.answer, NOW + i * 100);
    store.getState().advance(NOW + i * 100 + 50);
  }
  expect(store.getState().lastSummary).toMatchObject({ lessonId: outcome.lessonId, lessonTitle: 'Biology notes', correct: 3, total: 3 });
  expect(store.getState().progress['imported:maya']).toMatchObject({ total: 3, correct: 3 });
  await flush();

  // Relaunch: the material, its lesson and the chosen lesson id come back from storage.
  jest.resetModules();
  mod = load();
  store = mod.useVisualNovelStore;
  await store.persist.rehydrate();
  expect(store.getState().materials).toHaveLength(1);
  expect(store.getState().materials[0]).toMatchObject({ id: outcome.materialId, lessonId: outcome.lessonId });
  expect(store.getState().customLessons).toHaveLength(1);
  expect(store.getState().lessonId).toBe(outcome.lessonId);
  expect(store.getState().lastSummary?.lessonTitle).toBe('Biology notes');
  expect(catalog().lessonById(outcome.lessonId, store.getState().customLessons).title).toBe('Biology notes');
  expect(catalog().LESSONS).toHaveLength(3);
});

it('returns a plain error for bad text and clears an active imported lesson when its material is removed', async () => {
  const store = load().useVisualNovelStore;
  const bad = store.getState().addMaterial({ text: 'Too short.', license: 'user' });
  expect(bad).toEqual({ ok: false, error: 'That text is too short. Add at least 4 full sentences so Atlantis can make a lesson.' });
  expect(store.getState().materials).toHaveLength(0);

  const outcome = store.getState().addMaterial({ title: 'My notes', sourceName: 'Pasted notes', text: TEXT, license: 'user' });
  expect(outcome.ok).toBe(true);
  if (!outcome.ok) return;
  store.getState().selectCharacter('jake');
  store.getState().setSkipStory(true);
  store.getState().start(NOW);
  expect(store.getState().activeSession?.lessonId).toBe(outcome.lessonId);
  store.getState().removeMaterial(outcome.materialId);
  expect(store.getState().materials).toHaveLength(0);
  expect(store.getState().customLessons).toHaveLength(0);
  expect(store.getState().activeSession).toBeNull();
  expect(store.getState().lessonId).toBe(load().initialVisualNovelData().lessonId);
  store.getState().selectLesson('missing-material');
  expect(store.getState().lessonId).toBe(load().initialVisualNovelData().lessonId);
});

/** Visual Novel optional AI scenes and chat presentation: migration, loading/ready/error states, stale replies, saving. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { generateGroundedScene } from '../../../src/visualNovel/aiScene';
import {
  VISUAL_NOVEL_STORAGE_KEY, VISUAL_NOVEL_STORE_VERSION, initialVisualNovelData, migrateVisualNovelData, useVisualNovelStore,
} from '../../../src/visualNovel/store';
import { lessonById } from '../../../src/visualNovel/catalog';

jest.mock('../../../src/visualNovel/aiScene', () => {
  const actual = jest.requireActual('../../../src/visualNovel/aiScene');
  return { ...actual, generateGroundedScene: jest.fn() };
});

const mockGenerate = generateGroundedScene as jest.MockedFunction<typeof generateGroundedScene>;
const NOW = Date.UTC(2026, 11, 26, 12, 0, 0);
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function startScene(): void {
  const store = useVisualNovelStore.getState();
  store.selectCharacter('jake');
  store.setLength(3);
  store.start(NOW);
}

async function savedPayload(): Promise<any> {
  await flush();
  return JSON.parse((await AsyncStorage.getItem(VISUAL_NOVEL_STORAGE_KEY)) ?? '{}');
}

beforeEach(async () => {
  mockGenerate.mockReset();
  await AsyncStorage.clear();
  useVisualNovelStore.setState(initialVisualNovelData());
});

afterEach(async () => {
  await flush();
});

describe('migrateVisualNovelData', () => {
  it('returns defaults for missing or invalid data', () => {
    expect(migrateVisualNovelData(null)).toEqual(initialVisualNovelData());
    expect(migrateVisualNovelData('bad')).toEqual(initialVisualNovelData());
    const cleaned = migrateVisualNovelData({
      characterId: 'nobody', lessonId: 'missing-lesson', difficulty: 'extreme', length: 4,
      romance: 'yes', skipStory: 1, progress: 'bad', reviews: 7, paused: 'yes',
      aiScenes: 'yes', chatPresentation: 'yes', chatGuideId: 'unknown',
      sceneNarration: { status: 'loading', text: 'half scene' },
    });
    expect(cleaned).toMatchObject({
      characterId: null, difficulty: 'standard', length: 5, romance: false, skipStory: false,
      progress: {}, reviews: {}, paused: false, aiScenes: false, chatPresentation: false, chatGuideId: 'shelly',
    });
    expect(cleaned.lessonId).toBe(initialVisualNovelData().lessonId);
    expect(cleaned.sceneNarration.status).toBe('idle');
    expect(cleaned.sceneNarration.text).toBe('');
  });

  it('keeps saved progress, session and a ready scene while defaulting old fields off', () => {
    const old = {
      characterId: 'maya', lessonId: 'biology-cells', difficulty: 'challenge', length: 7,
      romance: true, skipStory: true, progress: { 'biology:maya': { total: 3, correct: 2 } }, reviews: { k: { strength: 1 } },
      activeSession: { id: 'session-1', lessonId: 'biology-cells' }, paused: true, lastSummary: { correct: 2 },
    };
    const migrated = migrateVisualNovelData(old);
    expect(migrated).toMatchObject({
      characterId: 'maya', lessonId: 'biology-cells', difficulty: 'challenge', length: 7, romance: true, skipStory: true,
      paused: true, aiScenes: false, chatPresentation: false, chatGuideId: 'shelly',
    });
    expect(migrated.progress['biology:maya']).toEqual({ total: 3, correct: 2 });
    expect(migrated.reviews.k).toEqual({ strength: 1 });
    expect(migrated.activeSession).toEqual({ id: 'session-1', lessonId: 'biology-cells' });
    expect(migrated.lastSummary).toEqual({ correct: 2 });
    const withScene = migrateVisualNovelData({
      ...old, aiScenes: true, chatPresentation: true, chatGuideId: 'prof-owl',
      sceneNarration: { status: 'ready', text: 'Saved scene.', at: 123, error: null, sessionId: 'session-1', sourceTitle: 'Notes' },
    });
    expect(withScene.aiScenes).toBe(true);
    expect(withScene.chatPresentation).toBe(true);
    expect(withScene.chatGuideId).toBe('prof-owl');
    expect(withScene.sceneNarration).toEqual({
      status: 'ready', text: 'Saved scene.', at: 123, error: null, sessionId: 'session-1', sourceTitle: 'Notes',
    });
  });
});

describe('AI scene store state', () => {
  it('does nothing without a session or outside the scene phase', async () => {
    await useVisualNovelStore.getState().generateAiScene();
    expect(mockGenerate).not.toHaveBeenCalled();
    startScene();
    useVisualNovelStore.getState().chooseAction('guided');
    expect(useVisualNovelStore.getState().activeSession?.phase).toBe('question');
    await useVisualNovelStore.getState().generateAiScene();
    expect(mockGenerate).not.toHaveBeenCalled();
    expect(useVisualNovelStore.getState().sceneNarration.status).toBe('idle');
  });

  it('shows loading, then a ready scene tied to the active session and source', async () => {
    const request = deferred<string>();
    mockGenerate.mockReturnValueOnce(request.promise);
    startScene();
    const session = useVisualNovelStore.getState().activeSession!;
    const lesson = lessonById(session.lessonId);
    const pending = useVisualNovelStore.getState().generateAiScene();
    expect(useVisualNovelStore.getState().sceneNarration).toEqual({
      status: 'loading', text: '', at: null, error: null, sessionId: session.id, sourceTitle: lesson.source.title,
    });
    expect(mockGenerate).toHaveBeenCalledWith(lesson, expect.objectContaining({ id: 'jake' }));
    request.resolve('A short grounded scene.');
    await pending;
    const narration = useVisualNovelStore.getState().sceneNarration;
    expect(narration).toMatchObject({
      status: 'ready', text: 'A short grounded scene.', error: null, sessionId: session.id, sourceTitle: lesson.source.title,
    });
    expect(typeof narration.at).toBe('number');
    expect(useVisualNovelStore.getState().activeSession).toEqual(session);
  });

  it('stores a plain error and keeps the session and built-in scene usable', async () => {
    mockGenerate.mockRejectedValueOnce(new Error('Could not write the AI scene: No text model is ready.'));
    startScene();
    const session = useVisualNovelStore.getState().activeSession!;
    await useVisualNovelStore.getState().generateAiScene();
    const narration = useVisualNovelStore.getState().sceneNarration;
    expect(narration).toMatchObject({
      status: 'error', text: '', at: null, error: 'Could not write the AI scene: No text model is ready.', sessionId: session.id,
    });
    expect(useVisualNovelStore.getState().activeSession).toEqual(session);
    expect(useVisualNovelStore.getState().activeSession?.phase).toBe('scene');
  });

  it('ignores a stale reply after a new session or a cleared scene', async () => {
    const first = deferred<string>();
    mockGenerate.mockReturnValueOnce(first.promise);
    startScene();
    const pending = useVisualNovelStore.getState().generateAiScene();
    const replacementStartedAt = NOW + 5000;
    useVisualNovelStore.getState().start(replacementStartedAt);
    expect(useVisualNovelStore.getState().sceneNarration.status).toBe('idle');
    first.resolve('Too late for the old session.');
    await pending;
    expect(useVisualNovelStore.getState().sceneNarration.status).toBe('idle');
    expect(useVisualNovelStore.getState().activeSession?.startedAt).toBe(replacementStartedAt);

    const second = deferred<string>();
    mockGenerate.mockReturnValueOnce(second.promise);
    const secondPending = useVisualNovelStore.getState().generateAiScene();
    useVisualNovelStore.getState().clearAiScene();
    second.resolve('Also too late.');
    await secondPending;
    expect(useVisualNovelStore.getState().sceneNarration.status).toBe('idle');
  });

  it('starts each new lesson with no old narration and clears ready narration on request', async () => {
    mockGenerate.mockResolvedValueOnce('First scene.');
    startScene();
    await useVisualNovelStore.getState().generateAiScene();
    expect(useVisualNovelStore.getState().sceneNarration.status).toBe('ready');
    useVisualNovelStore.getState().start(NOW + 1000);
    expect(useVisualNovelStore.getState().sceneNarration.status).toBe('idle');
    mockGenerate.mockResolvedValueOnce('Second scene.');
    await useVisualNovelStore.getState().generateAiScene();
    expect(useVisualNovelStore.getState().sceneNarration.text).toBe('Second scene.');
    useVisualNovelStore.getState().clearAiScene();
    expect(useVisualNovelStore.getState().sceneNarration.status).toBe('idle');
  });

  it('keeps the optional flag, chat guide and ready scene across storage reload, and never saves loading', async () => {
    startScene();
    const request = deferred<string>();
    mockGenerate.mockReturnValueOnce(request.promise);
    useVisualNovelStore.getState().setAiScenes(true);
    const pending = useVisualNovelStore.getState().generateAiScene();
    const loadingPayload = await savedPayload();
    expect(loadingPayload.version).toBe(VISUAL_NOVEL_STORE_VERSION);
    expect(loadingPayload.state.aiScenes).toBe(true);
    expect(loadingPayload.state.sceneNarration.status).toBe('idle');
    expect(loadingPayload.state.activeSession?.phase).toBe('scene');
    request.resolve('Saved scene.');
    await pending;
    useVisualNovelStore.getState().setChatPresentation(true);
    useVisualNovelStore.getState().setChatGuideId('maya');
    const readyPayload = await savedPayload();
    expect(readyPayload.state.chatPresentation).toBe(true);
    expect(readyPayload.state.chatGuideId).toBe('maya');
    expect(readyPayload.state.sceneNarration).toMatchObject({ status: 'ready', text: 'Saved scene.' });
    expect(readyPayload.state.progress['mathematics:jake'].sessions).toBe(1);
  });

  it('migrates a v1 saved store on rehydrate and persists the new chat settings', async () => {
    await AsyncStorage.setItem(VISUAL_NOVEL_STORAGE_KEY, JSON.stringify({
      state: {
        characterId: 'shelly', lessonId: 'history-sources', difficulty: 'easy', length: 5, romance: false, skipStory: true,
        progress: {}, reviews: {}, activeSession: null, paused: false, lastSummary: null,
      },
      version: 1,
    }));
    await useVisualNovelStore.persist.rehydrate();
    expect(useVisualNovelStore.getState()).toMatchObject({
      characterId: 'shelly', lessonId: 'history-sources', skipStory: true,
      aiScenes: false, chatPresentation: false, chatGuideId: 'shelly',
    });
    useVisualNovelStore.getState().setChatPresentation(true);
    useVisualNovelStore.getState().setChatGuideId('prof-owl');
    (useVisualNovelStore.getState().setChatGuideId as (id: string) => void)('not-a-guide');
    expect(useVisualNovelStore.getState().chatGuideId).toBe('prof-owl');
    const payload = await savedPayload();
    expect(payload.state).toMatchObject({ chatPresentation: true, chatGuideId: 'prof-owl', characterId: 'shelly' });
  });
});

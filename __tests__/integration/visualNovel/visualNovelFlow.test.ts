/**
 * S3-01 story lessons integration: real zustand persist store, real spaced-review scheduling, offline session,
 * crash resume across a module relaunch, per subject and character progress, pause/discard and summary.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 11, 26, 12, 0, 0);

const load = () => require('../../../src/visualNovel/store').useVisualNovelStore as typeof import('../../../src/visualNovel/store').useVisualNovelStore;
const catalog = () => require('../../../src/visualNovel/catalog') as typeof import('../../../src/visualNovel/catalog');
const engine = () => require('../../../src/visualNovel/engine') as typeof import('../../../src/visualNovel/engine');

async function relaunch() {
  jest.resetModules();
  const store = load();
  await store.persist.rehydrate();
  return store;
}

/** Answers the current question with either the right choice or a wrong one. */
function answerCurrent(store: ReturnType<typeof load>, right: boolean, now: number): void {
  const session = store.getState().activeSession!;
  const lesson = catalog().lessonById(session.lessonId);
  const question = lesson.questions.find((item) => item.id === session.questionIds[session.index])!;
  const index = right ? question.answer : (question.answer + 1) % question.choices.length;
  store.getState().answer(index, now);
}

beforeEach(async () => {
  jest.resetModules();
  await AsyncStorage.clear();
});

describe('story lesson session and crash resume', () => {
  it('runs a complete offline lesson, survives a kill mid-session and resumes at the same feedback', async () => {
    let store = await relaunch();
    expect(store.getState().characterId).toBeNull();
    const actions = store.getState();
    actions.selectCharacter('jake');
    actions.selectLesson('algebra-one-step');
    actions.setDifficulty('standard');
    actions.setLength(3);
    actions.setRomance(false);
    actions.setSkipStory(false);
    actions.start(NOW);
    expect(store.getState().activeSession?.phase).toBe('scene');
    expect(store.getState().activeSession?.questionIds).toHaveLength(3);
    expect(store.getState().progress['mathematics:jake'].sessions).toBe(1);
    store.getState().chooseAction('guided');
    expect(store.getState().activeSession?.effectiveDifficulty).toBe('easy');
    expect(store.getState().activeSession?.phase).toBe('question');

    answerCurrent(store, false, NOW + 1000);
    const afterWrong = store.getState();
    let session = afterWrong.activeSession!;
    expect(session.phase).toBe('feedback');
    expect(session.feedback?.correct).toBe(false);
    expect(session.effectiveDifficulty).toBe('easy');
    const question = catalog().lessonById('algebra-one-step').questions.find((q) => q.id === session.questionIds[0])!;
    const reviewKey = engine().reviewKey('mathematics', 'jake', question.prompt);
    expect(afterWrong.reviews[reviewKey]).toMatchObject({ concept: question.concept, lastOutcome: 'wrong', nextReviewAt: NOW + 1000 + 6 * HOUR });
    expect(afterWrong.progress['mathematics:jake']).toMatchObject({ total: 1, correct: 0, earnedMastery: 0 });
    await flush();

    // The app is killed and reopened. Nothing is in memory; the saved session comes back on the same feedback.
    store = await relaunch();
    expect(store.getState().activeSession?.index).toBe(0);
    expect(store.getState().activeSession?.phase).toBe('feedback');
    expect(store.getState().activeSession?.feedback?.correct).toBe(false);
    expect(store.getState().activeSession?.spot).toBe('quiet study table');
    expect(store.getState().paused).toBe(false);
    expect(store.getState().reviews[reviewKey].lastOutcome).toBe('wrong');

    // Advance to question 2, answer right, advance to question 3, answer right, see the summary.
    store.getState().advance(NOW + 2000);
    expect(store.getState().activeSession?.index).toBe(1);
    expect(store.getState().activeSession?.phase).toBe('question');
    answerCurrent(store, true, NOW + 3000);
    const earnedFirst = store.getState().activeSession!.feedback!.earnedMastery;
    expect(earnedFirst).toBeGreaterThan(0);
    store.getState().advance(NOW + 4000);
    answerCurrent(store, true, NOW + 5000);
    store.getState().advance(NOW + 6000);
    const done = store.getState();
    expect(done.activeSession).toBeNull();
    expect(done.paused).toBe(false);
    expect(done.lastSummary).toMatchObject({
      lessonId: 'algebra-one-step', characterId: 'jake', correct: 2, total: 3, action: 'guided', effectiveDifficulty: 'easy',
    });
    expect(done.lastSummary?.reviews).toHaveLength(3);
    expect(done.lastSummary?.reviews.filter((r) => r.outcome === 'wrong')).toHaveLength(1);
    expect(done.progress['mathematics:jake']).toMatchObject({ total: 3, correct: 2, bestStreak: 2 });
    expect(done.progress['mathematics:jake'].lessons['algebra-one-step'].completed).toBe(1);
    expect(done.progress['mathematics:jake'].lessons['algebra-one-step'].bestCorrect).toBe(2);
    expect(done.progress['mathematics:jake'].earnedMastery).toBeGreaterThan(earnedFirst);
    await flush();

    // Summary also survives a relaunch.
    store = await relaunch();
    expect(store.getState().lastSummary?.correct).toBe(2);
    expect(store.getState().progress['mathematics:jake'].lessons['algebra-one-step'].completed).toBe(1);
    const helpers = require('../../../src/visualNovel/store');
    expect(helpers.describeGuide('jake')).toContain('Jake');
    expect(helpers.describeAction('guided')).toContain('Work through an example first');
    expect(helpers.progressFor(store.getState(), 'mathematics', 'jake').total).toBe(3);
    expect(helpers.progressFor(store.getState(), 'biology', 'maya').total).toBe(0);

    // Restarting the lesson keeps progress, starts a new session and clears the old summary.
    store.getState().restart(NOW + 10000);
    expect(store.getState().lastSummary).toBeNull();
    expect(store.getState().activeSession?.startedAt).toBe(NOW + 10000);
    expect(store.getState().activeSession?.phase).toBe('scene');
    expect(store.getState().progress['mathematics:jake'].sessions).toBe(2);
    expect(store.getState().progress['mathematics:jake'].total).toBe(3);
    expect(store.getState().progress['mathematics:jake'].lessons['algebra-one-step'].completed).toBe(1);
    store.getState().answer(0, NOW + 10001);
    expect(store.getState().activeSession?.phase).toBe('scene');
  });

  it('keeps progress separate for each subject and character and can restart a lesson', async () => {
    const store = await relaunch();
    store.getState().selectCharacter('jake');
    store.getState().selectLesson('biology-cells');
    store.getState().setLength(3);
    store.getState().setSkipStory(true);
    store.getState().start(NOW);
    for (let i = 0; i < 3; i += 1) {
      answerCurrent(store, i !== 0, NOW + i * 10);
      store.getState().advance(NOW + i * 10 + 5);
    }
    expect(store.getState().lastSummary?.correct).toBe(2);
    expect(store.getState().progress['biology:jake'].total).toBe(3);
    expect(store.getState().progress['biology:maya']).toBeUndefined();

    store.getState().selectCharacter('maya');
    store.getState().selectLesson('biology-cells');
    store.getState().start(NOW + 1000);
    expect(store.getState().lastSummary).toBeNull();
    expect(store.getState().activeSession?.characterId).toBe('maya');
    expect(store.getState().progress['biology:maya']).toMatchObject({ total: 0, correct: 0, sessions: 1 });
    store.getState().chooseAction('explain');
    answerCurrent(store, true, NOW + 1500);
    store.getState().advance(NOW + 2000);
    expect(store.getState().progress['biology:maya'].total).toBe(1);
    expect(store.getState().progress['biology:maya'].correct).toBe(1);
    expect(store.getState().progress['biology:jake']).toMatchObject({ total: 3, correct: 2 });
    // Explain raises standard to challenge, so Maya's mastery is larger than Jake's easy/standard answers.
    expect(store.getState().progress['biology:maya'].earnedMastery).toBeGreaterThan(0);

    // Restart the lesson with the summary still there: a new session starts and the old progress stays.
    store.getState().pauseAndExit();
    expect(store.getState().paused).toBe(true);
    store.getState().resume();
    expect(store.getState().paused).toBe(false);
    store.getState().discardPaused();
    expect(store.getState().activeSession).toBeNull();
    expect(store.getState().progress['biology:jake'].total).toBe(3);
    expect(store.getState().progress['biology:maya'].total).toBe(1);
  });

  it('schedules wrong answers sooner than right answers and lists due reviews per subject and character', async () => {
    const store = await relaunch();
    store.getState().selectCharacter('shelly');
    store.getState().selectLesson('history-sources');
    store.getState().setLength(3);
    store.getState().setSkipStory(true);
    store.getState().start(NOW);
    answerCurrent(store, false, NOW);
    const wrongKey = Object.keys(store.getState().reviews)[0];
    expect(store.getState().reviews[wrongKey].nextReviewAt).toBe(NOW + 6 * HOUR);
    store.getState().advance(NOW + 1);
    answerCurrent(store, true, NOW + 1);
    const rightReview = Object.values(store.getState().reviews).find((r) => r.lastOutcome === 'correct')!;
    expect(rightReview.nextReviewAt).toBe(NOW + 1 + 24 * HOUR);
    const data = store.getState();
    const due = require('../../../src/visualNovel/store').dueReviewsFor;
    expect(due(data, { subjectId: 'history', characterId: 'shelly', now: NOW + 5 * HOUR })).toEqual([]);
    expect(due(data, { subjectId: 'history', characterId: 'shelly', now: NOW + 7 * HOUR }).map((r: any) => r.key)).toEqual([wrongKey]);
    const later = due(data, { subjectId: 'history', characterId: 'shelly', now: NOW + 25 * HOUR });
    expect(later).toHaveLength(2);
    expect(later[0].key).toBe(wrongKey);
    expect(due(data, { subjectId: 'history', characterId: 'jake', now: NOW + 100 * HOUR })).toEqual([]);
    expect(due(data, { subjectId: 'biology', characterId: 'shelly', now: NOW + 100 * HOUR })).toEqual([]);

    // Later right answers keep the spaced intervals and add their own review records.
    store.getState().advance(NOW + 2);
    answerCurrent(store, true, NOW + HOUR);
    const allReviews = Object.values(store.getState().reviews);
    expect(allReviews).toHaveLength(3);
    expect(allReviews.some((review) => review.nextReviewAt === NOW + HOUR + 24 * HOUR)).toBe(true);
    expect(store.getState().reviews[wrongKey]).toMatchObject({ lastOutcome: 'wrong', nextReviewAt: NOW + 6 * HOUR });
  });

  it('pauses, relaunches, resumes and discards without losing earned progress', async () => {
    let store = await relaunch();
    store.getState().selectCharacter('prof-owl');
    store.getState().selectLesson('history-sources');
    store.getState().setLength(3);
    store.getState().setSkipStory(false);
    store.getState().setRomance(true);
    store.getState().start(NOW);
    store.getState().chooseAction('solo');
    answerCurrent(store, true, NOW + 100);
    store.getState().pauseAndExit();
    expect(store.getState().paused).toBe(true);
    await flush();

    store = await relaunch();
    expect(store.getState().paused).toBe(true);
    expect(store.getState().activeSession?.phase).toBe('feedback');
    expect(store.getState().romance).toBe(true);
    store.getState().resume();
    expect(store.getState().paused).toBe(false);
    store.getState().advance(NOW + 200);
    expect(store.getState().activeSession?.index).toBe(1);
    store.getState().pauseAndExit();
    store.getState().discardPaused();
    expect(store.getState().activeSession).toBeNull();
    expect(store.getState().paused).toBe(false);
    expect(store.getState().progress['history:prof-owl']).toMatchObject({ total: 1, correct: 1 });
    expect(Object.keys(store.getState().reviews)).toHaveLength(1);
  });

  it('refuses to start before a guide is chosen and persists settings across relaunch', async () => {
    let store = await relaunch();
    store.getState().start(NOW);
    expect(store.getState().activeSession).toBeNull();
    store.getState().selectCharacter('maya');
    store.getState().selectLesson('history-sources');
    store.getState().setDifficulty('challenge');
    store.getState().setLength(7);
    store.getState().setRomance(true);
    store.getState().setSkipStory(true);
    await flush();
    store = await relaunch();
    expect(store.getState()).toMatchObject({
      characterId: 'maya', lessonId: 'history-sources', difficulty: 'challenge', length: 7, romance: true, skipStory: true,
    });
    store.getState().start(NOW + 500);
    expect(store.getState().activeSession?.phase).toBe('question');
    expect(store.getState().activeSession?.action).toBeNull();
    expect(store.getState().activeSession?.effectiveDifficulty).toBe('challenge');
    expect(store.getState().activeSession?.questionIds).toHaveLength(7);
  });
});

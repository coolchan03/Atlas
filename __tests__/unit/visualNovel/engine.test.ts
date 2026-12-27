/** S3-01 story lessons: catalog integrity, character selection, branching, grading, mastery and spaced review. */
import {
  MASTERY_WEIGHT, MAX_DIALOGUE_CHARS, advanceSession, answerQuestion, buildSummary, chooseAction, createSession,
  hintAvailable, masteryEarned, moodFor, portraitFor, reviewKey, scheduleReview, selectQuestionIds, workingDifficulty,
} from '../../../src/visualNovel/engine';
import {
  ACTIONS, CHARACTERS, DIFFICULTIES, DIFFICULTY_INFO, LESSONS, SCENES, SESSION_LENGTHS, SUBJECTS, DEFAULT_LESSON_ID,
  characterById, lessonById, sceneById,
} from '../../../src/visualNovel/catalog';

const NOW = Date.UTC(2026, 11, 26, 12, 0, 0);
const HOUR = 3_600_000;

const startFixture = (over: Partial<Parameters<typeof createSession>[0]> = {}) => createSession({
  lessonId: 'algebra-one-step', characterId: 'jake', difficulty: 'standard', length: 3,
  skipStory: false, romance: false, now: NOW, ...over,
});

describe('story lesson catalog', () => {
  it('lists four original adult guides including Jake and Shelly', () => {
    expect(DEFAULT_LESSON_ID).toBe('algebra-one-step');
    expect(SUBJECTS.map((subject) => subject.id)).toEqual(['mathematics', 'biology', 'history']);
    expect(SESSION_LENGTHS).toEqual([3, 5, 7]);
    expect(DIFFICULTIES).toEqual(['easy', 'standard', 'challenge']);
    expect(DIFFICULTY_INFO.challenge.label).toBe('Challenge');
    expect(CHARACTERS.map((c) => c.id)).toEqual(['jake', 'maya', 'prof-owl', 'shelly']);
    expect(CHARACTERS.every((c) => c.adult === true)).toBe(true);
    expect(CHARACTERS.map((c) => c.name)).toEqual(expect.arrayContaining(['Jake', 'Shelly']));
    for (const character of CHARACTERS) {
      expect(character.expressions.length).toBeGreaterThanOrEqual(1);
      expect(character.expressions.length).toBeLessThanOrEqual(3);
      expect(character.expressions.some((e) => e.mood === 'neutral')).toBe(true);
      expect(character.greeting('Algebra')).toContain(character.name);
      expect(character.praise).toContain(character.name);
      expect(character.retry).toContain(character.name);
      expect(character.blurb.length).toBeGreaterThan(10);
    }
  });

  it('ships three complete original offline lessons with seven valid questions each across the four scenes', () => {
    expect(LESSONS).toHaveLength(3);
    expect(new Set(LESSONS.map((l) => l.subjectId)).size).toBe(3);
    for (const lesson of LESSONS) {
      expect(sceneById(lesson.sceneId).id).toBe(lesson.sceneId);
      expect(lessonById(lesson.id).id).toBe(lesson.id);
      expect(lesson.source.license).toBe('original');
      expect(lesson.source.note).toMatch(/original lesson written for atlas/i);
      expect(lesson.source.note).toMatch(/not copied/i);
      expect(lesson.questions).toHaveLength(7);
      expect(new Set(lesson.questions.map((q) => q.id)).size).toBe(7);
      expect(new Set(lesson.questions.map((q) => q.concept)).size).toBe(7);
      for (const question of lesson.questions) {
        expect(question.choices).toHaveLength(4);
        expect(question.answer).toBeGreaterThanOrEqual(0);
        expect(question.answer).toBeLessThan(question.choices.length);
        expect(new Set(question.choices).size).toBe(4);
        expect(question.explanation.length).toBeGreaterThan(15);
        expect(question.hint.length).toBeGreaterThan(5);
        expect(question.sourceNote.length).toBeGreaterThan(5);
        expect(question.prompt.trim().length).toBeGreaterThan(5);
      }
    }
  });

  it('covers all four scenes and all three educational action branches', () => {
    expect(SCENES.map((s) => s.id)).toEqual(['library', 'cafe', 'field-trip', 'laboratory']);
    expect(SCENES.map((s) => s.name)).toEqual(['Library', 'Cafe', 'Field trip', 'Laboratory']);
    expect(ACTIONS.map((a) => a.id)).toEqual(['guided', 'solo', 'explain']);
    for (const scene of SCENES) {
      expect(Object.keys(scene.spots).sort()).toEqual(['explain', 'guided', 'solo']);
      expect(scene.description.length).toBeGreaterThan(15);
    }
  });
});

describe('character selection and optional romance', () => {
  it('falls back to the first guide and neutral portrait for unknown values', () => {
    expect(characterById(null).id).toBe('jake');
    expect(characterById(undefined).id).toBe('jake');
    expect(characterById('maya').name).toBe('Maya');
    expect(portraitFor(characterById('maya'), 'warm').mood).toBe('warm');
    expect(portraitFor(characterById('maya'), 'happy').mood).toBe('neutral');
    expect(portraitFor(characterById('shelly'), 'happy').mood).toBe('happy');
    expect(portraitFor(characterById('shelly'), 'thinking').mood).toBe('thinking');
    expect(moodFor({ phase: 'scene', feedback: null, answers: [] })).toBe('thinking');
    expect(moodFor({ phase: 'feedback', feedback: { correct: true } as any, answers: [] })).toBe('happy');
    expect(moodFor({ phase: 'feedback', feedback: { correct: false } as any, answers: [] })).toBe('thinking');
  });

  it('keeps romance tone off by default and only adds an optional light line when turned on', () => {
    const off = startFixture({ romance: false });
    const on = startFixture({ romance: true, characterId: 'maya' });
    const maya = characterById('maya');
    expect(off.dialogue.join(' ')).not.toContain(characterById('jake').light ?? 'Good to spend');
    expect(on.dialogue).toContain(maya.light);
    const jakeOn = startFixture({ romance: true, characterId: 'jake' });
    expect(jakeOn.dialogue).toContain(characterById('jake').light);
  });

  it('never changes questions, correct answers or mastery when romance tone differs', () => {
    for (const lesson of LESSONS) {
      const off = startFixture({ lessonId: lesson.id, romance: false, characterId: 'shelly' });
      const on = startFixture({ lessonId: lesson.id, romance: true, characterId: 'shelly' });
      expect(off.questionIds).toEqual(on.questionIds);
      const question = lesson.questions.find((q) => q.id === off.questionIds[0])!;
      const wrongOff = answerQuestion(chooseAction(off, 'solo'), lesson, { choiceIndex: (question.answer + 1) % 4, nextReviewAt: NOW + HOUR });
      const wrongOn = answerQuestion(chooseAction(on, 'solo'), lesson, { choiceIndex: (question.answer + 1) % 4, nextReviewAt: NOW + HOUR });
      expect(wrongOff.feedback?.correct).toBe(false);
      expect(wrongOn.feedback?.correct).toBe(false);
      expect(wrongOff.earnedMastery).toBe(0);
      expect(wrongOn.earnedMastery).toBe(0);
    }
  });
});

describe('branching scenes and action choices', () => {
  it('starts in the scene phase for a lesson and lets the learner skip the story', () => {
    const story = startFixture();
    expect(story.phase).toBe('scene');
    expect(story.sceneId).toBe('library');
    expect(story.action).toBeNull();
    expect(story.spot).toBeNull();
    expect(story.questionIds).toHaveLength(3);
    const skipped = startFixture({ skipStory: true });
    expect(skipped.phase).toBe('question');
    expect(skipped.dialogue).toEqual(['Story skipped. The questions begin now.']);
    expect(skipped.action).toBeNull();
    expect(skipped.effectiveDifficulty).toBe('standard');
  });

  it('changes dialogue, scene spot, working difficulty and mastery bonus, not the correct answer', () => {
    const lesson = lessonById('algebra-one-step');
    const base = startFixture({ difficulty: 'standard', skipStory: false });
    const guided = chooseAction(base, 'guided');
    const solo = chooseAction(base, 'solo');
    const explain = chooseAction(base, 'explain');
    expect(guided.spot).toBe('quiet study table');
    expect(solo.spot).toBe('window seat');
    expect(explain.spot).toBe('small whiteboard corner');
    expect(guided.effectiveDifficulty).toBe('easy');
    expect(solo.effectiveDifficulty).toBe('standard');
    expect(explain.effectiveDifficulty).toBe('challenge');
    expect(guided.dialogue).not.toEqual(solo.dialogue);
    expect(explain.dialogue.join(' ')).toContain('teach the idea back');
    expect(guided.phase).toBe('question');
    const question = lesson.questions.find((q) => q.id === solo.questionIds[0])!;
    const earned: Record<string, number> = {};
    for (const session of [guided, solo, explain]) {
      expect(session.questionIds).toEqual(solo.questionIds);
      expect(session.action).not.toBeNull();
      const right = answerQuestion(session, lesson, { choiceIndex: question.answer, nextReviewAt: NOW + HOUR });
      const wrong = answerQuestion(session, lesson, { choiceIndex: (question.answer + 1) % 4, nextReviewAt: NOW + HOUR });
      expect(right.feedback?.correct).toBe(true);
      expect(wrong.feedback?.correct).toBe(false);
      expect(right.effectiveDifficulty).toBe(session.effectiveDifficulty);
      earned[session.action!] = right.earnedMastery;
    }
    expect(earned.guided).toBeGreaterThan(0);
    expect(earned.guided).toBeLessThan(earned.solo);
    expect(earned.explain).toBeGreaterThan(earned.solo);
    expect(answerQuestion(base, lesson, { choiceIndex: question.answer, nextReviewAt: NOW })).toBe(base);
  });

  it('maps working difficulty up and down at the edges as described', () => {
    expect(workingDifficulty('easy', 'guided')).toBe('easy');
    expect(workingDifficulty('challenge', 'guided')).toBe('standard');
    expect(workingDifficulty('easy', 'explain')).toBe('standard');
    expect(workingDifficulty('challenge', 'explain')).toBe('challenge');
    expect(workingDifficulty('standard', null)).toBe('standard');
    expect(masteryEarned(false, 'challenge', 'explain')).toBe(0);
    expect(masteryEarned(true, 'easy', 'guided')).toBeCloseTo(MASTERY_WEIGHT.easy * 0.8);
    expect(masteryEarned(true, 'standard', 'solo')).toBeCloseTo(MASTERY_WEIGHT.standard);
    expect(masteryEarned(true, 'challenge', 'explain')).toBeCloseTo(MASTERY_WEIGHT.challenge * 1.2);
  });

  it('only offers hints on the easy working difficulty', () => {
    expect(hintAvailable('easy')).toBe(true);
    expect(hintAvailable('standard')).toBe(false);
    expect(hintAvailable('challenge')).toBe(false);
  });

  it('keeps every spoken line inside the length cap', () => {
    for (const lesson of LESSONS) {
      for (const character of CHARACTERS) {
        const session = startFixture({ lessonId: lesson.id, characterId: character.id, skipStory: false, romance: true });
        for (const line of session.dialogue) expect(line.length).toBeLessThanOrEqual(MAX_DIALOGUE_CHARS);
        for (const action of ACTIONS) {
          const next = chooseAction(session, action.id);
          expect(next.phase).toBe('question');
          for (const line of next.dialogue) expect(line.length).toBeLessThanOrEqual(MAX_DIALOGUE_CHARS);
        }
        expect(character.greeting(lesson.title).length).toBeLessThanOrEqual(MAX_DIALOGUE_CHARS);
      }
    }
  });
});

describe('answers, mastery and spaced review', () => {
  it('grades only by the chosen answer, explains wrong answers and records review time', () => {
    const lesson = lessonById('biology-cells');
    const session = chooseAction(startFixture({ lessonId: lesson.id, difficulty: 'standard', skipStory: false }), 'solo');
    const question = lesson.questions.find((q) => q.id === session.questionIds[0])!;
    const wrongIndex = (question.answer + 1) % question.choices.length;
    const nextReviewAt = NOW + 6 * HOUR;
    const wrong = answerQuestion(session, lesson, { choiceIndex: wrongIndex, nextReviewAt });
    expect(wrong.phase).toBe('feedback');
    expect(wrong.feedback).toMatchObject({
      selectedIndex: wrongIndex, correct: false, concept: question.concept, topic: question.topic,
      question: question.prompt, explanation: question.explanation, sourceNote: question.sourceNote,
      earnedMastery: 0, nextReviewAt,
    });
    expect(wrong.earnedMastery).toBe(0);
    expect(wrong.streak).toBe(0);
    expect(wrong.answers).toHaveLength(1);
    expect(wrong.answers[0]).toMatchObject({ correct: false, outcome: 'wrong', nextReviewAt, earnedMastery: 0 });
    expect(wrong.dialogue[0]).toBe(characterById('jake').retry);

    const right = answerQuestion(session, lesson, { choiceIndex: question.answer, nextReviewAt: NOW + 24 * HOUR });
    expect(right.feedback?.correct).toBe(true);
    expect(right.feedback?.explanation).toBe(question.explanation);
    expect(right.earnedMastery).toBeGreaterThan(0);
    expect(right.streak).toBe(1);
    expect(right.dialogue[0]).toBe(characterById('jake').praise);

    expect(answerQuestion(wrong, lesson, { choiceIndex: question.answer, nextReviewAt })).toBe(wrong);
    expect(answerQuestion(session, lesson, { choiceIndex: 9, nextReviewAt })).toBe(session);
    expect(answerQuestion(session, lesson, { choiceIndex: -1, nextReviewAt })).toBe(session);
  });

  it('reuses the existing spacing intervals: wrong returns in 6 hours, right in 1 then 3 then 7 days', () => {
    const lesson = lessonById('algebra-one-step');
    const question = lesson.questions[0];
    const key = reviewKey('mathematics', 'jake', question.prompt);
    const firstWrong = scheduleReview(undefined, { subjectId: 'mathematics', characterId: 'jake', lessonId: lesson.id, question, outcome: 'wrong', now: NOW });
    expect(firstWrong.key).toBe(key);
    expect(firstWrong.nextReviewAt - NOW).toBe(6 * HOUR);
    expect(firstWrong.attempts).toBe(1);
    expect(firstWrong.lastOutcome).toBe('wrong');
    expect(firstWrong.strength).toBe(0);

    const right1 = scheduleReview(firstWrong, { subjectId: 'mathematics', characterId: 'jake', lessonId: lesson.id, question, outcome: 'correct', now: NOW + HOUR });
    expect(right1.nextReviewAt - (NOW + HOUR)).toBe(24 * HOUR);
    expect(right1.streak).toBe(1);
    expect(right1.attempts).toBe(2);
    const right2 = scheduleReview(right1, { subjectId: 'mathematics', characterId: 'jake', lessonId: lesson.id, question, outcome: 'correct', now: NOW + 2 * HOUR });
    expect(right2.nextReviewAt - (NOW + 2 * HOUR)).toBe(3 * 24 * HOUR);
    const right3 = scheduleReview(right2, { subjectId: 'mathematics', characterId: 'jake', lessonId: lesson.id, question, outcome: 'correct', now: NOW + 3 * HOUR });
    expect(right3.nextReviewAt - (NOW + 3 * HOUR)).toBe(7 * 24 * HOUR);
    expect(reviewKey('biology', 'jake', question.prompt)).not.toBe(key);
    expect(reviewKey('mathematics', 'maya', question.prompt)).not.toBe(key);
  });

  it('advances through a whole session and builds a summary where wrong answers are valid results', () => {
    const lesson = lessonById('history-sources');
    let session: any = chooseAction(startFixture({ lessonId: lesson.id, length: 3, skipStory: false, characterId: 'prof-owl' }), 'explain');
    expect(session.dialogue[0]).toContain('Professor Owl');
    let now = NOW;
    let summary: ReturnType<typeof buildSummary> | null = null;
    for (let i = 0; i < 3; i += 1) {
      const question = lesson.questions.find((q) => q.id === session.questionIds[session.index])!;
      const chosen = i === 1 ? (question.answer + 1) % 4 : question.answer;
      session = answerQuestion(session, lesson, { choiceIndex: chosen, nextReviewAt: now + 6 * HOUR });
      expect(session.phase).toBe('feedback');
      const result = advanceSession(session, now + 1000);
      if (i < 2) {
        expect(result.summary).toBeNull();
        expect(result.session?.phase).toBe('question');
        expect(result.session?.index).toBe(i + 1);
        expect(result.session?.feedback).toBeNull();
        session = result.session;
      } else {
        expect(result.session).toBeNull();
        summary = result.summary;
      }
      now += 2000;
    }
    expect(summary).not.toBeNull();
    expect(summary).toMatchObject({
      lessonId: lesson.id, lessonTitle: lesson.title, subjectId: lesson.subjectId, characterId: 'prof-owl',
      characterName: 'Professor Owl', correct: 2, total: 3, action: 'explain', baseDifficulty: 'standard',
      effectiveDifficulty: 'challenge', skipStory: false,
    });
    expect(summary!.earnedMastery).toBeGreaterThan(0);
    expect(summary!.reviews).toHaveLength(3);
    expect(summary!.reviews.filter((r) => r.outcome === 'wrong')).toHaveLength(1);
    expect(summary!.reviews.filter((r) => r.outcome === 'correct')).toHaveLength(2);
    expect(advanceSession(session, now).summary).toMatchObject({ correct: 2, total: 3 });
    const inQuestion = chooseAction(createSession({ lessonId: lesson.id, characterId: 'prof-owl', difficulty: 'standard', length: 3, skipStory: false, romance: false, now: NOW }), 'solo');
    const next = advanceSession(inQuestion, now);
    expect(next.summary).toBeNull();
    expect(next.session).toBe(inQuestion);
  });

  it('selects unique deterministic questions per length and varies order by seed', () => {
    for (const lesson of LESSONS) {
      for (const length of SESSION_LENGTHS) {
        const ids = selectQuestionIds(lesson, length, 'seed');
        expect(ids).toHaveLength(length);
        expect(new Set(ids).size).toBe(length);
        expect(ids).toEqual(selectQuestionIds(lesson, length, 'seed'));
        for (const id of ids) expect(lesson.questions.some((q) => q.id === id)).toBe(true);
      }
      const orderA = selectQuestionIds(lesson, 7, 'jake:0');
      const orderB = selectQuestionIds(lesson, 7, 'maya:1');
      expect(new Set(orderA).size).toBe(7);
      expect(orderA).not.toEqual(orderB);
    }
  });
});

/**
 * The person's own practice mistakes are put in front of the AI in the exam's project chats, so reviewing errors works from real results.
 * Real stores and the real exam setup; only the phone's storage is the boundary.
 */
import { installNativeBoundary } from '../harness/nativeBoundary';

beforeEach(() => { jest.resetModules(); installNativeBoundary({ fs: true }); });

const q = (id: string, topic: string, prompt: string) => ({ id, topic, examCode: 'FAR', kind: 'truefalse', prompt, answer: true });

function seed() {
  const setup = require('../../src/cpa/setup');
  setup.setupCpaExam('FAR');
  const cpa = require('../../src/cpa/store').useCpa;
  const store = require('../../src/study/exercises').useExerciseStore;
  const projectId = cpa.getState().exams.FAR.projectId;
  const exercises = [
    q('a', 'Leases', 'A lessee records a right-of-use asset for most leases.'), q('b', 'Leases', 'A short-term lease must be capitalised.'), q('c', 'Leases', 'The lease liability is the present value of payments.'),
    q('d', 'Inventory', 'FIFO assumes the oldest goods are sold first.'), q('e', 'Bonds', 'A discount bond has an effective rate above its stated rate.'),
  ];
  store.setState({
    exercises: Object.fromEntries(exercises.map((e) => [e.id, e])),
    progress: {
      a: { box: 1, due: 0, attempts: 3, correct: 1, last: false }, b: { box: 1, due: 0, attempts: 3, correct: 0, last: false }, c: { box: 2, due: 0, attempts: 2, correct: 2, last: true },
      d: { box: 3, due: 0, attempts: 1, correct: 1, last: true }, e: { box: 1, due: 0, attempts: 0, correct: 0 },
    },
  });
  return { projectId, mistakes: require('../../src/cpa/mistakes'), store };
}

it('lists the topics the person gets wrong, worst first, with a most-missed question', () => {
  const { projectId, mistakes } = seed();
  const note = mistakes.mistakesNote(projectId);
  expect(note).toMatch(/THE PERSON'S PRACTICE MISTAKES SO FAR/);
  expect(note).toMatch(/- FAR, Leases: 2 of 3 wrong the last time, 5 wrong answers in all\. Most missed: "A short-term lease must be capitalised\./);
  expect(note).not.toMatch(/Inventory/); // all right
  expect(note).not.toMatch(/Bonds/); // never tried
});

it('says nothing outside the exam project, and nothing when there are no mistakes', () => {
  const { projectId, mistakes, store } = seed();
  expect(mistakes.mistakesNote('some-other-project')).toBe('');
  expect(mistakes.mistakesNote(null)).toBe('');
  store.setState({ progress: {} });
  expect(mistakes.mistakesNote(projectId)).toBe('');
});

it('lists a topic once in the shared CPA project, even with two exams set up and questions that carry no exam tag', () => {
  const setup = require('../../src/cpa/setup');
  setup.setupCpaExam('FAR'); setup.setupCpaExam('AUD');
  const cpa = require('../../src/cpa/store').useCpa;
  const store = require('../../src/study/exercises').useExerciseStore;
  const group = cpa.getState().groupProjectId;
  store.setState({
    exercises: { u: { id: 'u', topic: 'Leases', projectId: group, kind: 'truefalse', prompt: 'A lessee records a right-of-use asset.', answer: true } },
    progress: { u: { box: 1, due: 0, attempts: 2, correct: 0, last: false } },
  });
  const note = require('../../src/cpa/mistakes').mistakesNote(group);
  expect(note.match(/Leases/g)).toHaveLength(1);
});

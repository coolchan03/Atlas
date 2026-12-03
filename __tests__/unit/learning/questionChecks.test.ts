import { checkQuestion, similarity } from '../../../src/learning/questionChecks';

const topic = 'Safe drinking water';

test('a specific question on the topic passes', () => {
  expect(checkQuestion('How long should water be boiled to make it safe?', topic, [])).toEqual({ ok: true });
});

test('refuses a question that is too short or too long', () => {
  expect(checkQuestion('Why water?', topic, []).ok).toBe(false);
  expect(checkQuestion(`What is water ${'x'.repeat(320)}?`, topic, []).reason).toContain('longer than 300');
});

test('refuses a repeat of an answered question, even reworded slightly', () => {
  const answered = ['How long should water be boiled to make it safe?'];
  expect(checkQuestion('How long should water be boiled to make it safe?', topic, answered).reason).toContain('repeats');
  expect(checkQuestion('How long must water be boiled to make it safe', topic, answered).reason).toContain('repeats');
  expect(checkQuestion('What does chlorine do in a swimming pool?', topic, answered).ok).toBe(false);
});

test('refuses a question that shares no content word with the topic', () => {
  expect(checkQuestion('Which colour is the rented van?', topic, []).reason).toContain('does not mention the topic');
});

test('similarity is zero for no shared content words', () => {
  expect(similarity('boil water', 'rented van')).toBe(0);
});

test('two different questions on the same subject are not repeats', () => {
  expect(checkQuestion('How long should water be stored after boiling?', topic, ['How long should water be boiled to make it safe?']).ok).toBe(true);
});

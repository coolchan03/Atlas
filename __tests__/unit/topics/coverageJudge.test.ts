import { judgePrompt, judgeTopic, parseVerdict } from '../../../src/topics/coverageJudge';
import { matchExam } from '../../../src/topics/examMatch';
import { EXAMS } from '../../../src/cpa/blueprints';
import type { Course } from '../../../src/topics/store';

const course = { id: 'c1', squares: [], progress: {}, content: {} } as unknown as Course;
const far = EXAMS.find((e) => e.code === 'FAR')!;
const firstTopic = far.areas[0].topics[0];

test('the model answer is read as found, thin or missing, and anything else is left to the keyword check', () => {
  expect(parseVerdict('YES')).toBe('found');
  expect(parseVerdict(' partly. ')).toBe('thin');
  expect(parseVerdict('No, they do not.')).toBe('missing');
  expect(parseVerdict('I am not sure')).toBeNull();
});

test('the prompt names the topic and the passages, and caps the text it sends', () => {
  const long = 'x'.repeat(5000);
  const prompt = judgePrompt('Revenue recognition', ['Revenue is recognized when control passes.', long]);
  expect(prompt.user).toContain('Topic: Revenue recognition');
  expect(prompt.user).toContain('[1] Revenue is recognized when control passes.');
  expect(prompt.user.length).toBeLessThan(3500);
});

test('judging a topic asks the model once and returns its verdict', async () => {
  const ask = jest.fn(async () => 'PARTLY');
  await expect(judgeTopic('Leases', ['A lease conveys the right to use an asset.'], ask)).resolves.toBe('thin');
  expect(ask).toHaveBeenCalledTimes(1);
});

test('a model verdict replaces the keyword check for its topic', () => {
  const plain = matchExam({ code: 'FAR', course, passages: [], exercises: [], progress: {} });
  expect(plain.find((r) => r.topic === firstTopic)?.inBooks).toBe('missing');
  const judged = matchExam({ code: 'FAR', course, passages: [], exercises: [], progress: {}, judged: { [firstTopic]: 'found' } });
  expect(judged.find((r) => r.topic === firstTopic)?.inBooks).toBe('found');
});

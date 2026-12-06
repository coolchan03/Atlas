import { matchExam } from '../../../src/topics/examMatch';
import type { Course } from '../../../src/topics/store';

const course = { id: 'c1', squares: [], progress: {}, content: {} } as unknown as Course;
const passages = [
  'Revenue is recognized when the entity satisfies a performance obligation by transferring control of a good or service.',
  'Under the five-step model, revenue recognition requires identifying the contract with the customer.',
  'A lease is a contract that conveys the right to control the use of an identified asset for a period of time.',
  'Lessees recognize a right-of-use asset and a lease liability at the commencement date.',
];

test('matcher reads common CPA wording as coverage for revenue and leases', () => {
  const rows = matchExam({ code: 'FAR', course, passages, exercises: [], progress: {} });
  const find = (topic: string) => rows.find((r) => r.topic.toLowerCase().includes(topic));
  expect(find('revenue')?.inBooks).toBe('found');
  expect(find('lease')?.inBooks).toBe('found');
});

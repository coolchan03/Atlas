jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
jest.mock('../../../src/services/tools/webSearchProviders', () => ({ searchWeb: jest.fn() }));
jest.mock('../../../src/services/tools/braveSearch', () => ({ braveSearch: jest.fn() }));
import { completeSmallTask } from '../../../src/services/engines';
import { coverLetterPrompt, pickSources, researchCompany, writeCoverLetter } from '../../../src/jobs/jobWriting';
import { newJob } from '../../../src/jobs/jobs';

const ask = completeSmallTask as jest.Mock;
const job = newJob({ posting: 'Staff Accountant at Lakeside Health\nGAAP, reconciliations' });

it('keeps one copy of each linked result', () => {
  const a = { title: 'A', snippet: 'a', url: 'https://a.example' };
  expect(pickSources([[a, { title: 'no link', snippet: '' }], [a, { title: 'B', snippet: 'b', url: 'https://b.example' }]]).map((s) => s.title)).toEqual(['A', 'B']);
});

it('writes a brief from the search results and lists its sources', async () => {
  ask.mockResolvedValueOnce('What they do: a regional hospital group [1].\nRecent news: opened a clinic [2].');
  const search = jest.fn(async (q: string) => [{ title: `Result for ${q}`, snippet: 'text', url: `https://example.com/${encodeURIComponent(q)}` }]);
  const brief = await researchCompany(job, search);
  expect(search).toHaveBeenCalledTimes(4);
  expect(brief).toContain('regional hospital group [1]');
  expect(brief).toMatch(/Sources:\n\[1\] Result for Lakeside Health company - https:\/\/example.com/);
});

it('says so when the search finds nothing', async () => {
  await expect(researchCompany(job, async () => [])).rejects.toThrow(/found nothing/);
});

it('tells the model to use only resume facts, and needs a resume', async () => {
  expect(coverLetterPrompt(job, 'Jo Smith, Bookkeeper', 'Jo')).toMatch(/Use only facts from the resume/);
  await expect(writeCoverLetter(job, '  ', 'Jo')).rejects.toThrow(/Pick a resume/);
  ask.mockResolvedValueOnce('Dear hiring team,\n'.padEnd(260, 'x'));
  await expect(writeCoverLetter(job, 'Jo Smith, Bookkeeper', 'Jo')).resolves.toMatch(/^Dear hiring team/);
});

import { wantsLongRun } from '../../src/longrun/intent';

it('offers Long run for a job over a folder or a great many documents, and for nothing else', () => {
  expect(wantsLongRun('Summarize every file in my Cases folder in plain English')).toBe(true);
  expect(wantsLongRun('Go through all the court cases and simplify each one')).toBe(true);
  expect(wantsLongRun('I have hundreds of documents, can you review them and list the deadlines?')).toBe(true);
  expect(wantsLongRun('Summarize this paragraph for me please, thanks a lot')).toBe(false);
  expect(wantsLongRun('What is in my folder?')).toBe(false); // no job to do
  expect(wantsLongRun('Tell me about all the cases of the famous detective')).toBe(false);
});

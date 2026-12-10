import { composeMusic } from '../../../src/music/composerAgent';

it('says what the composer is doing at each step, including when it falls back to the built-in composer', async () => {
  const lines: string[] = [];
  const ask = jest.fn(async () => 'no usable notes here');
  const composed = await composeMusic('calm rain', { style: 'rain', seconds: 20, ask, onProgress: (d) => lines.push(d) });
  expect(composed.via).toBe('built-in');
  expect(lines[0]).toMatch(/^planning the Rainy day tune: \d+ BPM, \d+ bars/);
  expect(lines.some((l) => /writing the score, question 1, the model is answering/.test(l))).toBe(true);
  expect(lines.some((l) => /the model could not write a usable tune/.test(l))).toBe(true);
});

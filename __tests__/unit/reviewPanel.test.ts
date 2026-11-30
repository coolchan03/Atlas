import { decidePanel, runPanel, REVIEWERS, type ReviewerId } from '../../src/knowledge/panel';

/** A fake model: each reviewer answers from a script, found by the reviewer's own instructions. */
const model = (script: Partial<Record<ReviewerId, string>>) => async (system: string): Promise<string> => {
  const r = REVIEWERS.find((x) => x.system === system)!;
  return script[r.id] ?? 'VERDICT: SUPPORTED\nREASON: Matches the original.\nMISSING: none\nCONFIDENCE: 0.9';
};
const review = async (script: Partial<Record<ReviewerId, string>>) => { const { reviews, expected } = await runPanel('FINDING: x\n\nORIGINAL: y', { ask: model(script) }); return decidePanel(reviews, expected); };

describe('the review panel and its manager', () => {
  it('asks three reviewers, each with its own instructions', async () => {
    const seen: string[] = [];
    await runPanel('x', { ask: async (system) => { seen.push(system); return 'VERDICT: SUPPORTED\nREASON: ok'; } });
    expect(new Set(seen).size).toBe(3);
    expect(REVIEWERS.map((r) => r.id)).toEqual(['claims', 'scope', 'skeptic']);
  });

  it('approves only when every reviewer supports it, confidently, with nothing missing', async () => {
    expect((await review({})).decision).toBe('approved');
    expect((await review({ scope: 'VERDICT: SUPPORTED\nREASON: ok\nMISSING: none\nCONFIDENCE: 0.4' })).decision).toBe('needs-review'); // unsure is not support
    expect((await review({ skeptic: 'VERDICT: SUPPORTED\nREASON: ok\nMISSING: the exception for estates\nCONFIDENCE: 0.9' })).decision).toBe('needs-review'); // something left out
  });

  it('sends a disagreement to a person with each objection attached', async () => {
    const d = await review({ scope: 'VERDICT: PARTIAL\nREASON: The original limits this to 2022.\nMISSING: the year\nCONFIDENCE: 0.8' });
    expect(d.decision).toBe('needs-review');
    expect(d.reason).toMatch(/scope: PARTIAL, The original limits this to 2022/);
    expect(d.reason).toMatch(/missing: the year/);
  });

  it('rejects only when most reviewers find it unsupported', async () => {
    const no = 'VERDICT: UNSUPPORTED\nREASON: Not in the original.\nMISSING: none\nCONFIDENCE: 0.9';
    expect((await review({ claims: no })).decision).toBe('needs-review'); // one against, two for
    expect((await review({ claims: no, skeptic: no })).decision).toBe('rejected');
  });

  it('makes no decision when a reviewer gives no usable answer', async () => {
    const d = await review({ scope: 'I am not sure what you mean.' });
    expect(d.decision).toBe('needs-review');
    expect(d.reason).toMatch(/Only 2 of 3 reviewers/);
  });
});

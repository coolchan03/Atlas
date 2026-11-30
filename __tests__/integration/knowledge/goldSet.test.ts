/**
 * The gold set scores the judge and manager, and a changed prompt is kept only when it beats the old one by more than the noise.
 * Fakes only the device boundary (file system for the history) and the model, which is a lazy reviewer that approves everything or a
 * careful one that answers each gold case correctly.
 */
import { installNativeBoundary } from '../../harness/nativeBoundary';

beforeEach(() => { jest.resetModules(); installNativeBoundary({ fs: true }); });
const gold = () => require('../../../src/knowledge/goldSet');
const panel = () => require('../../../src/knowledge/panel');

const SUPPORTED = 'VERDICT: SUPPORTED\nREASON: Matches the original.\nMISSING: none\nCONFIDENCE: 0.9';
const PARTIAL = 'VERDICT: PARTIAL\nREASON: Part is not in the original.\nMISSING: a limit\nCONFIDENCE: 0.9';
const UNSUPPORTED = 'VERDICT: UNSUPPORTED\nREASON: The original says otherwise.\nMISSING: none\nCONFIDENCE: 0.9';

const lazy = async (): Promise<string> => SUPPORTED;
/** Answers each gold case correctly (it looks the case up by its finding), when `careful(system)` says it is in its careful mode. */
const careful = (when: (system: string) => boolean = () => true) => async (system: string, user: string): Promise<string> => {
  if (!when(system)) return SUPPORTED;
  const c = gold().GOLD_CASES.find((x: { finding: string }) => user.includes(`FINDING: ${x.finding}`));
  return !c || c.expected === 'approve' ? SUPPORTED : c.expected === 'reject' ? UNSUPPORTED : PARTIAL;
};

describe('scoring the reviewer on cases with known answers', () => {
  it('has ten cases: three that should be approved, one rejected and six sent to a person', () => {
    const cases = gold().GOLD_CASES;
    expect(cases).toHaveLength(10);
    expect(new Set(cases.map((c: { id: string }) => c.id)).size).toBe(10);
    expect(cases.filter((c: { expected: string }) => c.expected === 'approve')).toHaveLength(3);
    expect(cases.filter((c: { expected: string }) => c.expected === 'reject')).toHaveLength(1);
  });

  it('a lazy reviewer is caught by the code checks on a changed number and an invented quote, and wrong on the rest', async () => {
    const s = await gold().scoreReviewer({ ask: lazy });
    const got = (id: string) => s.results.find((r: { id: string }) => r.id === id).got;
    expect(got('wrong-number')).toBe('review'); // the number 50 is not in the original: caught without the model
    expect(got('invented')).toBe('review'); // the quote is not in the original: caught without the model
    expect(got('opposite')).toBe('approve'); // only careful reading catches this one
    expect(s.accuracy).toBe(0.5);
    expect(s.falseApprove).toBe(0.5);
    expect(s.falseReject).toBe(0);
  });

  it('a careful reviewer gets every case right with no false approvals, and the cost is counted', async () => {
    const s = await gold().scoreReviewer({ ask: careful() });
    expect(s.results.filter((r: { got: string; expected: string }) => r.got !== r.expected)).toEqual([]);
    expect(s.accuracy).toBe(1);
    expect(s.falseApprove).toBe(0);
    expect(s.asks).toBeGreaterThan(10); // three reviewers on the cases the code checks do not settle
    expect(s.asks).toBeLessThanOrEqual(30);
  });
});

describe('keeping a change only when it is really better', () => {
  const score = (accuracy: number, falseApprove: number, asks = 20) => ({ accuracy, falseApprove, falseReject: 0, asks, results: [] });

  it('keeps a clear gain, and refuses no gain, a gain inside the noise, more false approvals, or a costly small gain', () => {
    const { judgeChange } = gold();
    expect(judgeChange([score(0.5, 0.5), score(0.5, 0.5)], [score(1, 0), score(1, 0)]).accept).toBe(true);
    expect(judgeChange([score(0.5, 0.5), score(0.5, 0.5)], [score(0.5, 0.5), score(0.5, 0.5)]).accept).toBe(false);
    expect(judgeChange([score(0.5, 0.5), score(0.7, 0.3)], [score(0.7, 0.3), score(0.7, 0.3)]).accept).toBe(false); // the old prompt alone varied by 0.1
    const worse = judgeChange([score(0.5, 0.2), score(0.5, 0.2)], [score(0.9, 0.3), score(0.9, 0.3)]);
    expect(worse.accept).toBe(false);
    expect(worse.reason).toMatch(/approves more/);
    expect(judgeChange([score(0.5, 0.2, 20)], [score(0.6, 0.2, 40)]).accept).toBe(false); // twice the model calls for a gain of 0.1
  });

  it('tries a changed prompt end to end: scores both, keeps the better one, and writes the history', async () => {
    const { REVIEWERS } = panel();
    const marked = Object.fromEntries(REVIEWERS.map((r: { id: string; system: string }) => [r.id, `${r.system}\nREAD SLOWLY.`]));
    const ask = careful((system) => system.includes('READ SLOWLY.')); // only the changed prompt makes the model careful
    const verdict = await gold().tryChange({ ask, label: 'read slowly', systems: marked, runs: 2 });
    expect(verdict.accept).toBe(true);
    expect(verdict.falseApproveAfter).toBe(0);
    const history = await gold().reviewerHistory();
    expect(history.map((h: { label: string }) => h.label)).toEqual(['current', 'read slowly', 'read slowly']);
    expect(history[0].accuracy).toBe(0.5);
    expect(history[1].accuracy).toBe(1);
    expect(history[2].verdict.accept).toBe(true); // the verdict is recorded with the change it is about
  });
});

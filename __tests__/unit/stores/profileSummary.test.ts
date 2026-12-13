import { parseSummary, profilePieces, summariseProfile, supportedBy, PIECE_CHARS } from '../../../src/stores/profileSummary';

describe('profile summary', () => {
  it('cuts a long text into pieces that fit a small model window', () => {
    const para = 'I work as an accountant in Houston. '.repeat(40);
    const text = Array.from({ length: 12 }, () => para).join('\n');
    const pieces = profilePieces(text);
    expect(pieces.length).toBeGreaterThan(1);
    expect(pieces.every((p) => p.length <= PIECE_CHARS)).toBe(true);
  });

  it('keeps fact lines and drops chatter and numbering', () => {
    expect(parseSummary('Sure, here are the facts:\n1. Works as an accountant in Houston\n- Has two cats named Pip and Moss\n\nok')).toEqual([
      'Works as an accountant in Houston', 'Has two cats named Pip and Moss',
    ]);
  });

  it('rejects a fact that shares nothing with the source', () => {
    const src = 'I work as an accountant in Houston and keep two cats.';
    expect(supportedBy(src, 'Works as an accountant in Houston')).toBe(true);
    expect(supportedBy(src, 'Climbed Everest twice without oxygen')).toBe(false);
  });

  it('summarises piece by piece, de-duplicates, and returns null when nothing usable comes back', async () => {
    const text = `${'I am a CPA candidate studying for REG and FAR in Houston.\n'.repeat(60)}${'I have two cats named Pip and Moss.\n'.repeat(60)}`;
    const replies = ['- CPA candidate studying for REG and FAR\n- Lives in Houston', '- Has two cats named Pip and Moss\n- CPA candidate studying for REG and FAR'];
    let n = 0;
    const seen: number[] = [];
    const facts = await summariseProfile(text, async () => replies[Math.min(n++, replies.length - 1)], (d) => seen.push(d));
    expect(facts).toEqual(['CPA candidate studying for REG and FAR', 'Lives in Houston', 'Has two cats named Pip and Moss']);
    expect(seen[seen.length - 1]).toBeGreaterThan(0);
    expect(await summariseProfile('hello there friend', async () => 'ok')).toBeNull();
  });
});

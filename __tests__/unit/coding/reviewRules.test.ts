import { draftCandidateRule, saveCandidateRule } from '../../../src/coding/reviewRules';

describe('rules from review comments', () => {
  it('does not write an unapproved candidate rule, and writes it once approved', async () => {
    const candidate = draftCandidateRule({ id: 'c1', body: 'Do not add a new  dependency for this.', path: 'src/x.ts' });
    expect(candidate.text).toBe('src/x.ts: Do not add a new dependency for this.');

    const files = new Map<string, string>([['CODING_RULES.md', '- Keep files under 500 lines.']]);
    const io = {
      readText: async (path: string) => files.get(path) ?? null,
      writeText: async (path: string, content: string) => {
        files.set(path, content);
      },
    };
    const before = files.get('CODING_RULES.md');

    expect(await saveCandidateRule(candidate, 'pending', io)).toBe(false);
    expect(await saveCandidateRule(candidate, 'rejected', io)).toBe(false);
    expect(files.get('CODING_RULES.md')).toBe(before);

    expect(await saveCandidateRule(candidate, 'approved', io)).toBe(true);
    expect(files.get('CODING_RULES.md')).toBe(
      '- Keep files under 500 lines.\n- src/x.ts: Do not add a new dependency for this.\n',
    );
  });
});

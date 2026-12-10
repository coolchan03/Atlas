/** Each drafting tool is reachable through the work-tool dispatch the agents use, and gives a plain answer. */
import { runWorkTool, WORK_TOOL_IDS } from '../../../src/services/tools/workTools';
import { DRAFTING_TOOL_SPECS } from '../../../src/services/tools/draftingTools';

describe('drafting tools', () => {
  it('registers every drafting tool with the work-tool dispatch', () => {
    for (const spec of DRAFTING_TOOL_SPECS) expect(WORK_TOOL_IDS.has(spec.id)).toBe(true);
  });

  it('counts chapter words and flags a chapter over its limit', () => {
    const out = runWorkTool('check_chapter_budgets', { chapters: JSON.stringify([{ title: 'One', text: 'a b c', limit: 2 }]) });
    expect(out).toContain('One: 3 words');
    expect(out).toContain('over the 2-word limit');
  });

  it('builds a plan and says which step is next', () => {
    const out = runWorkTool('step_plan', { titles: JSON.stringify(['Read', 'Write']), done: '[1]' });
    expect(out).toContain('1. [done] Read');
    expect(out).toContain('Next: Write');
  });

  it('drafts a rule from a review comment without saving it', () => {
    const out = runWorkTool('draft_coding_rule', { comment: 'Use  the  helper', path: 'src/a.ts' });
    expect(out).toMatch(/^Candidate rule \(not saved until approved\): src\/a\.ts: Use the helper/);
  });

  it('refuses a list that is not JSON', () => {
    expect(() => runWorkTool('check_pass_rates', { results: 'not json' })).toThrow('Results must be valid JSON.');
  });

  it('writes the build and test steps for the PC worker, in order', () => {
    const out = runWorkTool('build_gate_plan', { project: 'Atlas', build: 'npm run build', test: 'npm test' });
    expect(out).toContain('1. build: npm run build');
    expect(out).toContain('2. test: npm test');
  });
});

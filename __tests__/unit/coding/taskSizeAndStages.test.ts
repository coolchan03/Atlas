/** Task sizes and the work stages each one runs: small direct, medium with one review, large/extra large with plan, debug and improve. */
import { classifyTaskSize, SIZE_PLAN } from '../../../src/coding/taskSize';
import { runStagedTask, type StageHooks } from '../../../src/coding/taskStages';
import { improveTaskFor } from '../../../src/coding/bigTaskPlan';

const hooks = () => {
  const posts: string[] = [];
  const calls: string[] = [];
  const h: StageHooks = {
    plan: jest.fn(async () => { calls.push('plan'); return ['Structure', 'Features']; }),
    write: jest.fn(async () => { calls.push('write'); return 'wrote files'; }),
    debug: jest.fn(async (_t, round) => { calls.push(`debug${round}`); return { text: `debug ${round}`, clean: false }; }),
    improve: jest.fn(async (_t, area, round) => { calls.push(`${area}${round}`); return { text: `${area} done`, clean: false }; }),
    post: (text) => posts.push(text),
  };
  return { h, posts, calls };
};

describe('classifyTaskSize', () => {
  it('sizes requests into small, medium, large and extra large', () => {
    expect(classifyTaskSize('Rename the hello constant').size).toBe('small');
    expect(classifyTaskSize('Add a new feature for saving drafts').size).toBe('medium');
    expect(classifyTaskSize('Build a satirical news website with several pages, a search box, a dark mode and a contact form').size).toBe('large');
    expect(classifyTaskSize('Build an entire e-commerce marketplace from scratch with full-stack checkout, multi-user accounts and many pages').size).toBe('xlarge');
  });

  it('does not call a test page or a single website word a big job', () => {
    expect(classifyTaskSize('create a test news website').size).toBe('small');
    expect(classifyTaskSize('Build a simple test website').size).toBe('small');
    expect(classifyTaskSize('Build a website').size).toBe('medium');
  });

  it('respects an explicit size and explains its score', () => {
    expect(classifyTaskSize('This is a small change: tweak the button color').size).toBe('small');
    expect(classifyTaskSize('Extra large project: build a clone of a social network').size).toBe('xlarge');
    const info = classifyTaskSize('Build a website');
    expect(info.reasons.length).toBeGreaterThan(0);
    expect(SIZE_PLAN[info.size]).toBeTruthy();
  });
});

describe('runStagedTask', () => {
  it('does a small job directly without plan or passes', async () => {
    const { h, calls } = hooks();
    await runStagedTask('Rename the constant', classifyTaskSize('Rename the constant'), h);
    expect(calls).toEqual(['write']);
  });

  it('builds a medium job, then runs one review-and-fix pass', async () => {
    const { h, calls, posts } = hooks();
    await runStagedTask('Add a feature for saving drafts', classifyTaskSize('Add a feature for saving drafts'), h);
    expect(calls).toEqual(['write', 'debug1']);
    expect(posts.some((t) => /Task size: medium/.test(t))).toBe(true);
  });

  it('plans, builds, debugs and improves code and UI/UX for a large job', async () => {
    const { h, calls, posts } = hooks();
    const task = 'Build a satirical news website with several pages, a search box, a dark mode and a contact form';
    await runStagedTask(task, classifyTaskSize(task), h);
    expect(calls).toEqual(['plan', 'write', 'write', 'debug1', 'debug2', 'code1', 'ui1', 'ux1']);
    expect(posts.some((t) => /Step 2 of 2 done: Features/.test(t))).toBe(true);
    expect(posts.some((t) => /UI improvement/.test(t))).toBe(true);
  });

  it('adds more debug and improvement rounds for an extra large job', async () => {
    const { h, calls } = hooks();
    const task = 'Build an entire e-commerce marketplace from scratch with full-stack checkout, multi-user accounts and many pages';
    await runStagedTask(task, classifyTaskSize(task), h);
    expect(calls.filter((c) => c.startsWith('debug'))).toHaveLength(3);
    expect(calls.filter((c) => c.startsWith('code'))).toHaveLength(2);
    expect(calls.filter((c) => c.startsWith('ui'))).toHaveLength(2);
  });

  it('stops at the failed step and says which one failed', async () => {
    const { h, posts, calls } = hooks();
    (h.write as jest.Mock).mockResolvedValueOnce('ok').mockRejectedValueOnce(new Error('disk full'));
    const task = 'Build a satirical news website with several pages, a search box, a dark mode and a contact form';
    const out = await runStagedTask(task, classifyTaskSize(task), h);
    expect(out.stoppedEarly).toBe(true);
    expect(out.reason).toMatch(/Step 2 of 2 failed: Features/);
    expect(posts.some((t) => /disk full/.test(t))).toBe(true);
    expect(calls.some((c) => c.startsWith('debug'))).toBe(false);
  });

  it('stops a pass early when it reports clean', async () => {
    const { h, calls } = hooks();
    (h.debug as jest.Mock).mockImplementation(async (_t, round) => { calls.push(`debug${round}`); return { text: 'No bugs found.', clean: true }; });
    const task = 'Build a satirical news website with several pages, a search box, a dark mode and a contact form';
    await runStagedTask(task, classifyTaskSize(task), h);
    expect(calls.filter((c) => c.startsWith('debug'))).toHaveLength(1);
  });
});

describe('improveTaskFor', () => {
  it('asks for code quality, UI and UX changes in plain words', () => {
    expect(improveTaskFor('a site', 'code', 1)).toMatch(/code quality/i);
    expect(improveTaskFor('a site', 'ui', 1)).toMatch(/small and wide screens/i);
    expect(improveTaskFor('a site', 'ux', 1)).toMatch(/screen-reader/i);
  });
});

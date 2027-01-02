import { buildCodingRunReport, formatCodingRunReport, preflightNotes } from '../../../src/coding/runReport';

describe('reproducible coding run report (H22)', () => {
  it('states what the run can rely on before it starts', () => {
    expect(preflightNotes({ workFolder: 'C:\\code\\shop', shellAvailable: true })).toEqual([
      'Work folder: C:\\code\\shop (files stay inside it).',
      'Shell: available for tests and git steps.',
    ]);
    expect(preflightNotes({ workFolder: null, shellAvailable: false })).toEqual([
      'Work folder: not set; files are saved in the app workspace for this project.',
      'Shell: not available on this device, so commands, tests and git steps cannot run here.',
    ]);
  });

  it('counts changed lines, keeps checks, tests and the git note, and never claims tests that did not run', () => {
    const report = buildCodingRunReport({
      task: 'Add the cart total',
      startedAt: 1000,
      finishedAt: 3500,
      changed: [
        { path: 'src/cart.ts', before: 'const a = 1;\n', after: 'const a = 2;\nconst b = 3;\n' },
        { path: 'src/new.ts', before: null, after: 'export const x = 1;\n' },
        { path: 'src/same.ts', before: 'x\n', after: 'x\n' },
      ],
      checks: ['The code check after the edit found no problems.'],
      tests: [{ command: 'npm test', passed: true, summary: 'passed on attempt 1' }],
      preflight: preflightNotes({ workFolder: null, shellAvailable: true }),
      commitNote: 'Committed "Add the cart total" (abc123) on the branch atlas/add-the-cart.',
    });
    expect(report.changed).toEqual([
      { path: 'src/cart.ts', added: 2, removed: 1, isNew: false },
      { path: 'src/new.ts', added: 1, removed: 0, isNew: true },
    ]);
    const text = formatCodingRunReport(report);
    expect(text).toContain('File actions: Modified src/cart.ts; Created src/new.ts.');
    expect(text).toContain('Changed paths: src/cart.ts: +2 -1; src/new.ts: +1 -0 (new file).');
    expect(text).toContain('Checks: The code check after the edit found no problems..');
    expect(text).toContain('Tests: npm test: passed (passed on attempt 1).');
    expect(text).toContain('Git: Committed "Add the cart total" (abc123) on the branch atlas/add-the-cart..');
    expect(text).toContain('Duration: 2.5s. Undo and line diffs are in Agent activity.');

    const bare = buildCodingRunReport({ task: 'No-op', startedAt: 0, finishedAt: 10, changed: [] });
    const bareText = formatCodingRunReport(bare);
    expect(bareText).toContain('File actions: none.');
    expect(bareText).toContain('Changed paths: none.');
    expect(bareText).toContain('Checks: no code check ran.');
    expect(bareText).toContain('Tests: no tests were run in this task.');
    expect(bareText).toContain('Git: no git commit was made.');
  });

  it('shows a review note and the reason when a stalled run stops', () => {
    const report = buildCodingRunReport({
      task: 'Stuck', startedAt: 0, finishedAt: 1, changed: [],
      reviewNote: 'Found one open finding', stalled: 'The model reply stalled: no progress for 120 seconds.',
    });
    const text = formatCodingRunReport(report);
    expect(text).toContain('Review: Found one open finding');
    expect(text).toContain('Stopped by: The model reply stalled: no progress for 120 seconds.');
  });
});

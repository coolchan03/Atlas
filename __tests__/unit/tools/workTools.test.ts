import { executeToolCall } from '../../../src/services/tools/handlers';

describe('work tools via the tool dispatcher', () => {
  it('read_receipt returns vendor, date and total from receipt text and lists what is missing', async () => {
    const full = await executeToolCall({
      name: 'read_receipt',
      arguments: { text: 'Corner Cafe\n12/03/2026\nLatte 4.50\nTax 0.40\nTotal 4.90' },
    });
    expect(full.error).toBeUndefined();
    expect(full.content).toContain('Vendor: Corner Cafe');
    expect(full.content).toContain('Date: 2026-12-03');
    expect(full.content).toContain('Total: 4.90');
    expect(full.content).toContain('Tax: 0.40');

    const partial = await executeToolCall({ name: 'read_receipt', arguments: { text: 'Latte 4.50' } });
    expect(partial.content).toContain('Total: not found');
    expect(partial.content).toContain('Missing:');
  });

  it('check_expense flags a missing receipt above the limit and passes the rest', async () => {
    const flagged = await executeToolCall({
      name: 'check_expense',
      arguments: { amount_cents: '8000', has_receipt: 'false', receipt_limit_cents: '2500' },
    });
    expect(flagged.content).toContain('Flagged');
    const ok = await executeToolCall({
      name: 'check_expense',
      arguments: { amount_cents: '1000', has_receipt: 'false', receipt_limit_cents: '2500' },
    });
    expect(ok.content).toContain('Within policy');
  });

  it('contractor_report totals each payee for the year and flags the ones at the threshold', async () => {
    const payments = JSON.stringify([
      { payee: 'Ada', amount_cents: 40000, date: '2026-03-01' },
      { payee: 'ada', amount_cents: 30000, date: '2026-09-01' },
      { payee: 'Ben', amount_cents: 20000, date: '2026-05-01' },
      { payee: 'Ada', amount_cents: 99999, date: '2025-12-31' },
    ]);
    const r = await executeToolCall({
      name: 'contractor_report',
      arguments: { payments, year: '2026', threshold_cents: '60000' },
    });
    expect(r.error).toBeUndefined();
    expect(r.content).toContain('Ada: 700.00 in 2 payment(s) (at or over the threshold)');
    expect(r.content).toContain('Ben: 200.00 in 1 payment(s)');
    expect(r.content).toContain('1 payment(s) outside 2026');
  });

  it('month_end_status stops at the first human check and never approves it', async () => {
    const early = await executeToolCall({ name: 'month_end_status', arguments: { completed: '' } });
    expect(early.content).toContain('Automatic steps that can run now');
    expect(early.content).toContain('Import the month');
    const stopped = await executeToolCall({
      name: 'month_end_status',
      arguments: { completed: 'import,categorise' },
    });
    expect(stopped.content).toContain('Stopped for a person: "Review the transactions marked unsure"');
    const bad = await executeToolCall({ name: 'month_end_status', arguments: { completed: 'nope' } });
    expect(bad.error).toBeDefined();
  });

  it('tax_year_gaps lists the missing kinds for one year and refuses a bad line', async () => {
    const r = await executeToolCall({
      name: 'tax_year_gaps',
      arguments: { year: '2026', files: 'jan.pdf|bank-statement|2026\nw2.pdf|income|2026\nold.pdf|income|2025' },
    });
    expect(r.error).toBeUndefined();
    expect(r.content).toContain('Tax year 2026 is missing:');
    expect(r.content).toContain('expense-receipt');
    expect(r.content).not.toContain('income,');
    expect(r.content).toContain('1 file(s) belong to other years');
    const bad = await executeToolCall({ name: 'tax_year_gaps', arguments: { year: '2026', files: 'x|bogus|2026' } });
    expect(bad.error).toBeDefined();
  });

  it('literature_table marks agreeing and contradicting claims and refuses an entry with no quote', async () => {
    const entries = JSON.stringify([
      { sourceId: 'A', claimKey: 'sleep', claim: 'Sleep helps recall', value: 'positive', quote: 'p.3: "sleep helps"' },
      { sourceId: 'B', claimKey: 'sleep', claim: 'Sleep helps recall', value: 'no effect', quote: 'p.7: "no effect"' },
      { sourceId: 'C', claimKey: 'caffeine', claim: 'Caffeine helps', value: 'positive', quote: 'p.1: "helps"' },
    ]);
    const r = await executeToolCall({ name: 'literature_table', arguments: { entries } });
    expect(r.error).toBeUndefined();
    expect(r.content).toContain('sleep [contradict]');
    expect(r.content).toContain('caffeine [single]');
    const noQuote = JSON.stringify([{ sourceId: 'A', claimKey: 'k', claim: 'c', value: 'v', quote: '' }]);
    const bad = await executeToolCall({ name: 'literature_table', arguments: { entries: noQuote } });
    expect(bad.error).toBeDefined();
  });

  it('replication_plan lists steps and marks a number with no source table; nothing is run', async () => {
    const r = await executeToolCall({
      name: 'replication_plan',
      arguments: {
        title: 'Sleep and recall',
        code_url: 'https://example.org/code',
        reported_numbers: JSON.stringify([
          { id: 'n1', label: 'recall accuracy', value: '76.4', sourceTable: 'Table 2' },
          { id: 'n2', label: 'effect size', value: '0.3' },
        ]),
      },
    });
    expect(r.error).toBeUndefined();
    expect(r.content).toContain('not run yet');
    expect(r.content).toContain('Compare recall accuracy: 76.4');
    expect(r.content).toContain('[no source table]');
  });

  it('plan_worktree names a branch and a folder outside the main checkout and runs nothing', async () => {
    const r = await executeToolCall({
      name: 'plan_worktree',
      arguments: { repo_root: '/work/atlas', title: 'Fix the Login Bug!', kind: 'fix' },
    });
    expect(r.error).toBeUndefined();
    expect(r.content).toContain('Branch: fix/fix-the-login-bug');
    expect(r.content).toContain('Folder: /work/atlas/.claude/worktrees/fix-the-login-bug');
    expect(r.content).toContain('Not run yet');
    const bad = await executeToolCall({ name: 'plan_worktree', arguments: { repo_root: '/w', title: 'x', kind: 'nope' } });
    expect(bad.error).toBeDefined();
  });

  it('pr_checklist fails a source change with no test and a console.log, and passes a change with a test', async () => {
    const srcOnly = [
      '+++ b/src/feature.ts',
      '+console.log("debug")',
    ].join('\n');
    const bad = await executeToolCall({ name: 'pr_checklist', arguments: { diff: srcOnly } });
    expect(bad.content).toContain('FAIL tests');
    expect(bad.content).toContain('FAIL no-console');
    const withTest = [srcOnly, '+++ b/__tests__/feature.test.ts', '+it("works", () => {});'].join('\n');
    const good = await executeToolCall({ name: 'pr_checklist', arguments: { diff: withTest } });
    expect(good.content).toContain('PASS tests');
  });

  it('pr_checklist fails a file over 500 lines from the files the caller provides', async () => {
    const diff = ['+++ b/src/big.ts', '+export const x = 1;'].join('\n');
    const tooLong = JSON.stringify({ 'src/big.ts': 'const a = 1;\n'.repeat(520) });
    const bad = await executeToolCall({ name: 'pr_checklist', arguments: { diff, files: tooLong } });
    expect(bad.content).toContain('FAIL file-size: Over 500 lines: src/big.ts');

    const short = JSON.stringify({ 'src/big.ts': 'const a = 1;\n'.repeat(20) });
    const good = await executeToolCall({ name: 'pr_checklist', arguments: { diff, files: short } });
    expect(good.content).toContain('PASS file-size');
  });

  it('pr_checklist rejects a files value that is not a JSON object', async () => {
    const diff = ['+++ b/src/a.ts', '+export {};'].join('\n');
    const r = await executeToolCall({ name: 'pr_checklist', arguments: { diff, files: '["a"]' } });
    expect(r.error).toBeDefined();
  });

  it('review_skill reports a missing name and a description with no trigger', async () => {
    const text = '---\ndescription: Helps with tasks of many kinds and more things here okay\n---\n# Steps\n1. Do it\n';
    const r = await executeToolCall({ name: 'review_skill', arguments: { text } });
    expect(r.content).toContain('FAIL name');
    expect(r.content).toContain('FAIL trigger');
    expect(r.content).toContain('PASS steps');
  });

  it('review_skill reads frontmatter from a file saved with Windows line endings', async () => {
    const text = '---\r\nname: tax-notes\r\ndescription: Use when filing notes about the tax year and receipts for it\r\n---\r\n# Steps\r\n1. Do it\r\n';
    const r = await executeToolCall({ name: 'review_skill', arguments: { text } });
    expect(r.content).toContain('PASS frontmatter');
    expect(r.content).toContain('PASS name');
    expect(r.content).toContain('PASS trigger');
  });

  it('triage_log names the first error and the file and line from its stack', async () => {
    const tail = 'info start\nTypeError: boom\n    at run (src/feature.ts:42:7)\nlater error';
    const r = await executeToolCall({ name: 'triage_log', arguments: { tail } });
    expect(r.content).toBe('First error at src/feature.ts:42: TypeError: boom');
    const none = await executeToolCall({ name: 'triage_log', arguments: { tail: 'all good' } });
    expect(none.content).toBe('No error line found in this log.');
  });

  it('invoice_total sums net and tax exactly and rejects a bad amount', async () => {
    const lines = JSON.stringify([
      { description: 'Design', amount: '100.10', taxAmount: '10.01' },
      { description: 'Hosting', amount: '20.20' },
    ]);
    const r = await executeToolCall({ name: 'invoice_total', arguments: { lines } });
    expect(r.error).toBeUndefined();
    expect(r.content).toBe('Total: 130.31');
    const bad = await executeToolCall({ name: 'invoice_total', arguments: { lines: '[{"description":"x"}]' } });
    expect(bad.error).toBeDefined();
  });
});

import { analyzeSkillCapability, SKILL_STATUS_LABEL } from '../../../src/skills/skillCapabilities';
import type { ParsedSkill } from '../../../src/skills/parseSkill';
// The app registers its tool ids at startup; this lets the pure test know the built-in tool names.
import '../../../src/services/tools/registry';

const skill = (name: string, body: string, needs: string[] = []): ParsedSkill => ({
  name, description: `Run the ${name} workflow.`, body, needs, userInvocable: true,
});

describe('skill runtime status (audit NBUG-06)', () => {
  it('uses exactly the four user-facing labels', () => {
    expect(SKILL_STATUS_LABEL).toEqual({
      ready: 'Ready', 'needs-setup': 'Needs setup', 'instruction-only': 'Instruction-only', unavailable: 'Unavailable',
    });
  });

  it('labels an instruction-only pack as Instruction-only, never Ready', () => {
    const cap = analyzeSkillCapability(skill('tax-notes', 'Explain the main tax deadlines in plain words.'), { availableTools: ['calculator'], availablePrograms: [] });
    expect(cap.status).toBe('instruction-only');
    expect(cap.statusLabel).toBe('Instruction-only');
    expect(cap.adapters).toEqual([expect.objectContaining({ kind: 'manual-workflow' })]);
  });

  it('keeps a social crawl skill Unavailable while it needs its bundled script, even when the program exists', () => {
    const cap = analyzeSkillCapability(
      skill('social-crawl-fetch', 'Run scripts/socialcrawl.py to fetch posts.', ['python']),
      { availableTools: ['web_search'], availablePrograms: ['python'] },
    );
    expect(cap.status).toBe('unavailable');
    expect(cap.statusLabel).toBe('Unavailable');
    expect(cap.missingText).toContain('script scripts/socialcrawl.py');
    expect(cap.adapters).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'unsupported' })]));
  });

  it('marks B2B outreach Ready only when its program runtime exists', () => {
    const outreach = skill('b2b-outreach', 'Use the outreach steps to plan a short message sequence.', ['node']);
    const missing = analyzeSkillCapability(outreach, { availableTools: [], availablePrograms: [] });
    expect(missing.status).toBe('needs-setup');
    expect(missing.missingText).toBe('program node');
    expect(missing.adapters).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'windows-sandbox' })]));

    const ready = analyzeSkillCapability(outreach, { availableTools: [], availablePrograms: ['node'] });
    expect(ready.status).toBe('ready');
    expect(ready.statusLabel).toBe('Ready');
    expect(ready.adapters).toEqual([expect.objectContaining({ kind: 'windows-sandbox', label: 'Windows sandbox command' })]);
  });

  it('marks invoice organizer Ready only when its required runtime program is present', () => {
    const invoice = skill('invoice-organizer', 'Group invoices by month and client in a table.', ['python']);
    expect(analyzeSkillCapability(invoice, { availablePrograms: [] }).statusLabel).toBe('Needs setup');
    expect(analyzeSkillCapability(invoice, { availablePrograms: [] }).missingText).toBe('program python');
    expect(analyzeSkillCapability(invoice, { availablePrograms: ['python'] }).statusLabel).toBe('Ready');
  });

  it('marks bookkeeping and CPA skills Ready only when their app tool or MCP service exists', () => {
    const bookkeeping = skill('reconcile-books', 'Use `calculator` to check that the totals agree.');
    const noCalc = analyzeSkillCapability(bookkeeping, { availableTools: ['web_search'] });
    expect(noCalc.statusLabel).toBe('Needs setup');
    expect(noCalc.missingText).toBe('tool calculator');
    const withCalc = analyzeSkillCapability(bookkeeping, { availableTools: ['calculator'] });
    expect(withCalc.statusLabel).toBe('Ready');
    expect(withCalc.adapters).toEqual([expect.objectContaining({ kind: 'built-in-tool', label: 'Built-in app tools' })]);

    const cpa = skill('audit-workpaper', 'Call the MCP server tool to list supporting documents.');
    const noMcp = analyzeSkillCapability(cpa, { availableTools: [], hasMcp: false });
    expect(noMcp.statusLabel).toBe('Needs setup');
    expect(noMcp.missingText).toMatch(/MCP server/);
    const withMcp = analyzeSkillCapability(cpa, { availableTools: [], hasMcp: true });
    expect(withMcp.statusLabel).toBe('Ready');
    expect(withMcp.adapters).toEqual([expect.objectContaining({ kind: 'mcp-service', label: 'MCP service' })]);
  });

  it('does not mark a paid or finance text workflow as a working integration', () => {
    const finance = skill('finance-brief', 'Summarize the cash flow notes and list questions for the accountant.');
    const cap = analyzeSkillCapability(finance, { availableTools: ['calculator', 'web_search'] });
    expect(cap.statusLabel).toBe('Instruction-only');
    expect(cap.adapters.map((adapter) => adapter.kind)).not.toContain('built-in-tool');
    expect(cap.missing).toEqual([]);
  });
});

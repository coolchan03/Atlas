/** Lead discovery copy must not claim private groups or automatic outreach (audit C11). */
import { LEAD_TOOL_SPECS } from '../../../src/leads/leadTool';
import { formatLeadReport } from '../../../src/leads/runLeadSearch';
import type { StoredLead } from '../../../src/leads/leadStore';

describe('lead discovery limits are stated plainly', () => {
  it('describes public, search-indexed discovery and separates outreach from the tool', () => {
    const spec = LEAD_TOOL_SPECS[0];
    expect(spec.description).toMatch(/public, search-indexed sources/);
    expect(spec.description).toMatch(/never logs in/);
    expect(spec.description).toMatch(/never enters private groups or closed social communities/);
    expect(spec.description).toMatch(/never posts, emails, messages or contacts anyone automatically/);
    expect(spec.description).toMatch(/connected account and a draft the person approves/);
    expect(spec.description).not.toMatch(/monitor private|join private|auto-?outreach|send outreach for you/i);
  });

  it('says so in the scheduled lead report and keeps each lead origin', () => {
    const lead: StoredLead = {
      id: 'l1', title: 'Bookkeeper wanted', url: 'https://www.reddit.com/r/smallbusiness/comments/x', source: 'reddit', place: '',
      query: 'bookkeeper', foundAt: 1_700_000_000_000, retrievedAt: 1_700_000_000_000, status: 'new',
      accessScope: 'public-only', qualification: { query: 'bookkeeper', matchedTerms: ['bookkeeper'], score: 1, basis: 'query-match' },
    };
    const report = formatLeadReport({ query: 'bookkeeper', kind: 'clients', found: [lead], fresh: [lead], failed: [], receivedAt: 1 });
    expect(report).toContain('Public and search-indexed sources only; no private groups; Atlantis did not contact anyone.');
    expect(report).toContain('[Reddit] Bookkeeper wanted');
    expect(report).toContain(lead.url);
  });
});

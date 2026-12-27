import { approvalToolsForTeam } from '../../../src/teams/runner';
import { isAutoApprovedTeamTool } from '../../../src/teams/scope';
import { CAREER_FORMATS } from '../../../src/roundtable/careerFormats';

describe('team tool approvals', () => {
  it('preauthorizes only safe assigned writes, deduplicated', () => {
    expect(approvalToolsForTeam({ members: [
      { tools: ['draft_message', 'create_document'] },
      { tools: ['create_document', 'not_a_real_tool'] },
    ] })).toEqual(['draft_message', 'create_document']);
  });

  it('never preauthorizes sends, finance, deletes or execute tools from the broad team toggle (N20)', () => {
    const risky = ['run_shell', 'run_code', 'ssh_exec', 'browse_click', 'browse_type', 'github_write', 'github_open_pr',
      'email', 'bank_transfer', 'delete_file', 'manage_document', 'send_email', 'publish_post', 'merge_pr'];
    expect(approvalToolsForTeam({ members: [{ tools: risky }] })).toEqual([]);
    for (const name of risky) expect(isAutoApprovedTeamTool(name)).toBe(false);
    expect(isAutoApprovedTeamTool('draft_message')).toBe(true);
    expect(isAutoApprovedTeamTool('create_document')).toBe(true);
  });

  it('includes HR in the business roundtable and its discussion plan', () => {
    const format = CAREER_FORMATS.find((item) => item.id === 'business-team');
    expect(format?.roles('').some((role) => role.name === 'HR lead')).toBe(true);
    expect(format?.plan(1).some((step) => step.role === 'hr')).toBe(true);
  });
});

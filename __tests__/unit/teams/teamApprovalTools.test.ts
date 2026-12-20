import { approvalToolsForTeam } from '../../../src/teams/runner';
import { CAREER_FORMATS } from '../../../src/roundtable/careerFormats';

describe('team tool approvals', () => {
  it('preauthorizes only assigned tools that need approval, deduplicated', () => {
    expect(approvalToolsForTeam({ members: [
      { tools: ['draft_message', 'create_document'] },
      { tools: ['create_document', 'not_a_real_tool'] },
    ] })).toEqual(['draft_message', 'create_document']);
  });

  it('includes HR in the business roundtable and its discussion plan', () => {
    const format = CAREER_FORMATS.find((item) => item.id === 'business-team');
    expect(format?.roles('').some((role) => role.name === 'HR lead')).toBe(true);
    expect(format?.plan(1).some((step) => step.role === 'hr')).toBe(true);
  });
});

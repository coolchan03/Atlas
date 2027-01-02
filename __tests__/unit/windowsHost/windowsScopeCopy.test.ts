import { agentModeScope } from '../../../src/platform/agentScope';

describe('Windows Agent Mode scope copy', () => {
  it('names the file tools, Start menu apps and connected mail in what Windows Agent Mode can do', () => {
    const scope = agentModeScope('windows');
    const allowed = scope.permitted.join(' ');
    expect(allowed).toMatch(/Move, copy and make folders inside the Atlas folder/);
    expect(allowed).toMatch(/Start menu apps/);
    expect(allowed).toMatch(/Read email after a mailbox is connected/);
    expect(scope.summary).toMatch(/installed Start menu apps/);
    expect(scope.accessibilityServiceRequested).toBe(false);
  });
});

/** Audit A12: skill setup labels and consent-gated program verification. */
import { evaluateSkillHealth } from '../../../src/skills/skillHealth';
import { checkSkillProgramsWithConsent, type SkillSetupPlan } from '../../../src/skills/skillSetup';
import type { ParsedSkill } from '../../../src/skills/parseSkill';
import '../../../src/services/tools/registry';

const skill = (over: Partial<ParsedSkill> & { name: string }): ParsedSkill => ({
  description: 'Run the workflow.', body: 'Follow the steps.', userInvocable: true, needs: [], license: 'MIT', ...over,
});
const large = { parameterBillions: 7, contextTokens: 8192, tier: 'medium' as const };

describe('skill setup classification', () => {
  it('labels text recipes, executable skills, binary needs and script needs separately', () => {
    const recipe = evaluateSkillHealth(skill({ name: 'plain-recipe' }), { model: { parameterBillions: 1 } });
    expect(recipe.executionClass).toBe('recipe-only');
    expect(recipe.executionLabel).toMatch(/Recipe only/);

    const ready = evaluateSkillHealth(skill({ name: 'node-skill', body: 'Run node report.js.', needs: ['node'] }), {
      availablePrograms: ['node'], platform: 'windows', approvedActions: ['execute'], model: large,
    });
    expect(ready.status).toBe('ready');
    expect(ready.executionClass).toBe('executable');
    expect(ready.setup.programs[0]).toMatchObject({ name: 'node', present: true, verifyRequiresConsent: true });

    const missingBinary = evaluateSkillHealth(skill({ name: 'curl-skill', body: 'Run curl.', needs: ['curl'] }), {
      availablePrograms: [], platform: 'android', model: large,
    });
    expect(missingBinary.executionClass).toBe('needs-binary');
    expect(missingBinary.setup.programs[0]).toMatchObject({ name: 'curl', present: false, installSupported: false });
    expect(missingBinary.setup.needsConsentToCheckPrograms).toBe(true);

    const script = evaluateSkillHealth(skill({
      name: 'script-skill', body: 'Run scripts/fetch.py.', resources: [{ name: 'scripts/fetch.py', text: 'import requests' }],
    }), { availablePrograms: ['python'], platform: 'windows', model: large });
    expect(script.executionClass).toBe('needs-script');
    expect(script.setup.scripts[0]).toMatchObject({ path: 'scripts/fetch.py', bundled: true, resourceName: 'scripts/fetch.py', runnable: false });

    // A script that needs nothing but Python runs in the app's own Python, so no program is asked for.
    const inApp = evaluateSkillHealth(skill({
      name: 'sum-skill', body: 'Run scripts/sum.py.', needs: ['python3'], resources: [{ name: 'scripts/sum.py', text: 'print(1)' }],
    }), { availablePrograms: [], model: large });
    expect(inApp.executionClass).toBe('executable');
    expect(inApp.setup.scripts[0]).toMatchObject({ runnable: true });
  });

  it('lists MCP requirements as blocked until the server has the tool, then executable', () => {
    const mcp = skill({
      name: 'ledger-reader', body: 'Read the ledger totals.',
      mcpRequirements: [{ server: 'aera', tool: 'get_profit_and_loss' }],
    });
    const disconnected = evaluateSkillHealth(mcp, { model: large });
    expect(disconnected.status).toBe('needs-setup');
    expect(disconnected.executionClass).toBe('blocked');
    const connected = evaluateSkillHealth(mcp, {
      model: large,
      mcpConnections: { aera: { connected: true, tools: { get_profit_and_loss: {} } } },
    });
    expect(connected.status).toBe('ready');
    expect(connected.executionClass).toBe('executable');
  });

  it('marks a referenced script as not bundled when only instructions are present', () => {
    const health = evaluateSkillHealth(skill({ name: 'missing-script', body: 'Run scripts/missing.py.' }), { model: large });
    expect(health.executionClass).toBe('needs-script');
    expect(health.setup.scripts[0]).toMatchObject({ path: 'scripts/missing.py', bundled: false });
    expect(health.setup.scripts[0].note).toMatch(/not bundled/);
  });

  it('checks programs only on Windows and only with explicit consent', async () => {
    const plan: SkillSetupPlan = {
      executionClass: 'needs-binary', executionLabel: 'Needs a program',
      programs: [{ name: 'curl', present: false, verifyRequiresConsent: true, installSupported: true, note: '' }],
      scripts: [], missingPrograms: ['curl'], missingScripts: [], needsConsentToCheckPrograms: true, note: '',
    };
    const probe = jest.fn(async () => ({ available: true, detail: 'Found curl.' }));
    const noConsent = await checkSkillProgramsWithConsent({ plan, consent: false, platform: 'windows', probe });
    expect(noConsent.allowed).toBe(false);
    expect(noConsent.reason).toMatch(/consent/);
    expect(probe).not.toHaveBeenCalled();
    const android = await checkSkillProgramsWithConsent({ plan, consent: true, platform: 'android', probe });
    expect(android.allowed).toBe(false);
    expect(probe).not.toHaveBeenCalled();
    const ok = await checkSkillProgramsWithConsent({ plan, consent: true, platform: 'windows', probe });
    expect(ok.allowed).toBe(true);
    expect(probe).toHaveBeenCalledWith('curl');
    expect(ok.results).toEqual([{ name: 'curl', status: 'present', detail: 'Found curl.' }]);
  });

  it('reports a probe error as an error result and never claims a pass', async () => {
    const plan: SkillSetupPlan = {
      executionClass: 'needs-binary', executionLabel: 'Needs a program',
      programs: [
        { name: 'git', present: false, verifyRequiresConsent: true, installSupported: true, note: '' },
        { name: 'python', present: false, verifyRequiresConsent: true, installSupported: true, note: '' },
      ],
      scripts: [], missingPrograms: ['git', 'python'], missingScripts: [], needsConsentToCheckPrograms: true, note: '',
    };
    const probe = jest.fn(async (name: string) => {
      if (name === 'git') throw new Error('check failed');
      return false;
    });
    const out = await checkSkillProgramsWithConsent({ plan, consent: true, platform: 'win32', probe });
    expect(out.results).toEqual([
      { name: 'git', status: 'error', detail: 'check failed' },
      { name: 'python', status: 'missing', detail: 'Not found.' },
    ]);
  });
});

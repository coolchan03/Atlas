/** Audit AG-015: skill health separates text recipes from verified integrations. */
import { evaluateSkillHealth, planSkillTools, skillHealthLine, SKILL_HEALTH_LABEL } from '../../../src/skills/skillHealth';
import { SKILL_LIBRARY } from '../../../src/skills/library';
import type { ParsedSkill } from '../../../src/skills/parseSkill';
// Register the built-in tool ids so skill analysis can see real app tools.
import '../../../src/services/tools/registry';

const skill = (over: Partial<ParsedSkill> & { name: string }): ParsedSkill => ({
  description: 'Run the workflow when asked.', body: 'Follow these steps.', userInvocable: true, needs: [], license: 'MIT', ...over,
});
const large = { parameterBillions: 7, contextTokens: 8192, tier: 'medium' as const };

describe('skill health labels and recipe-only honesty', () => {
  it('uses clear health labels and never calls a text recipe automation', () => {
    expect(SKILL_HEALTH_LABEL).toEqual({
      ready: 'Ready', 'needs-setup': 'Needs setup', 'needs-auth': 'Needs sign-in', 'needs-key': 'Needs API key',
      'needs-approval': 'Needs approval', unavailable: 'Unavailable', 'recipe-only': 'Recipe only',
    });
    const recipe = skill({ name: 'email-notes', body: 'Send the email and save the file after the meeting.' });
    const health = evaluateSkillHealth(recipe, { availableTools: [], availablePrograms: [], model: { parameterBillions: 1 } });
    expect(health.status).toBe('recipe-only');
    expect(health.statusLabel).toBe('Recipe only');
    expect(health.executable).toBe(false);
    expect(health.recipeOnly).toBe(true);
    expect(health.canRunNow).toBe(false);
    expect(health.verifiedLive).toBe(false);
    expect(health.requiredActions).toEqual([]);
    expect(health.modelFit).toBe('fit');
    expect(health.summary).toMatch(/Text recipe only/);
    expect(health.checks.find((check) => check.id === 'approval')).toMatchObject({ ok: true });
    expect(skillHealthLine(health)).toMatch(/nothing is run/);
  });

  it('reports license identity and blocks executable skills with missing or unlisted licenses', () => {
    const recipe = skill({ name: 'plain', license: undefined });
    const unknownRecipe = evaluateSkillHealth(recipe, { availableTools: [] });
    expect(unknownRecipe.status).toBe('recipe-only');
    expect(unknownRecipe.license).toEqual({ id: null, allowlisted: false });
    expect(unknownRecipe.checks.find((check) => check.id === 'license')).toMatchObject({ ok: 'unknown' });

    const unlicensed = skill({ name: 'script-runner', body: 'Use `web_search` to check sources.', license: undefined });
    const blocked = evaluateSkillHealth(unlicensed, { availableTools: ['web_search'], model: large });
    expect(blocked.status).toBe('needs-setup');
    expect(blocked.reasons.join(' ')).toMatch(/No license is recorded/);

    const proprietary = skill({ name: 'vendor-tool', body: 'Use `web_search` to check sources.', license: 'Proprietary-1.0' });
    expect(evaluateSkillHealth(proprietary, { availableTools: ['web_search'], model: large }).status).toBe('unavailable');
    expect(evaluateSkillHealth(proprietary, { availableTools: ['web_search'], model: large, licensePolicy: ['Proprietary-1.0'] }).status).toBe('ready');
  });

  it('gives every curated built-in skill a verified license', () => {
    expect(SKILL_LIBRARY.every((item) => item.license === 'MIT' && item.source === 'Atlantis built-in skill library')).toBe(true);
    const health = evaluateSkillHealth(SKILL_LIBRARY[0], { availablePrograms: [], availableTools: [], model: large });
    expect(health.license).toEqual({ id: 'MIT', allowlisted: true });
    expect(health.checks.find((check) => check.id === 'license')).toMatchObject({ ok: true });
  });

  it('labels an API-key skill as Needs API key, not just Needs sign-in', () => {
    const keyed = skill({ name: 'openai-helper', requiresSecrets: ['OPENAI_API_KEY'], body: 'Draft a reply using the key.' });
    const health = evaluateSkillHealth(keyed, { model: large });
    expect(health.status).toBe('needs-key');
    expect(health.statusLabel).toBe('Needs API key');
    expect(health.missingText).toContain('API key OPENAI_API_KEY');
    expect(health.executionClass).toBe('blocked');
    expect(evaluateSkillHealth(keyed, { secretStates: { OPENAI_API_KEY: 'ready' }, model: large }).executionClass).toBe('executable');
    expect(health.recipeOnly).toBe(false);
  });

  it('treats a skill that asks for approval as executable, not as a plain recipe', () => {
    const approval = skill({ name: 'approval-only', body: 'Explain the plan in plain words.', requiresApproval: true });
    const health = evaluateSkillHealth(approval, { model: large });
    expect(health.executable).toBe(true);
    expect(health.status).toBe('needs-approval');
    expect(health.requiredActions).toContain('execute');
    expect(health.executionClass).toBe('executable');
  });
});

describe('skill health dependencies, auth, approval and receipts', () => {
  const nodeSkill = skill({ name: 'node-report', needs: ['node'], body: 'Run node to build the report.' });

  it('checks binaries, approval and live receipts before claiming readiness', () => {
    const missing = evaluateSkillHealth(nodeSkill, { availablePrograms: [], platform: 'windows' });
    expect(missing.status).toBe('needs-setup');
    expect(missing.reasons.join(' ')).toMatch(/Needs program node/);
    expect(missing.missingText).toContain('program node');

    const noApproval = evaluateSkillHealth(nodeSkill, { availablePrograms: ['node'], platform: 'windows', model: large });
    expect(noApproval.status).toBe('needs-approval');
    expect(noApproval.requiredActions).toContain('execute');
    expect(noApproval.reasons.join(' ')).toMatch(/Needs your approval/);

    const ready = evaluateSkillHealth(nodeSkill, { availablePrograms: ['node'], platform: 'windows', approvedActions: ['execute'], model: large });
    expect(ready.status).toBe('ready');
    expect(ready.canRunNow).toBe(true);
    expect(ready.verifiedLive).toBe(false);
    expect(ready.summary).toMatch(/No live dry-run receipt/);
    expect(skillHealthLine(ready)).toMatch(/No live dry-run receipt yet/);

    const failed = evaluateSkillHealth(nodeSkill, {
      availablePrograms: ['node'], platform: 'windows', approvedActions: ['execute'], model: large,
      receipts: { 'node-report': { status: 'fail', detail: 'exit 1', at: '2026-12-25T10:00:00Z' } },
    });
    expect(failed.status).toBe('needs-setup');
    expect(failed.verifiedLive).toBe(false);
    expect(failed.reasons.join(' ')).toMatch(/Last dry run failed.*exit 1/);

    const passed = evaluateSkillHealth(nodeSkill, {
      availablePrograms: ['node'], platform: 'windows', approvedActions: ['execute'], model: large,
      receipts: { 'node-report': { status: 'pass', at: '2026-12-25T10:05:00Z', reference: 'receipt-1' } },
    });
    expect(passed.status).toBe('ready');
    expect(passed.verifiedLive).toBe(true);
    expect(passed.summary).toMatch(/last live dry run passed/);
    expect(skillHealthLine(passed)).toMatch(/Last dry run passed/);
  });

  it('checks Python separately and reports a missing runtime', () => {
    const pySkill = skill({ name: 'sheet-sort', needs: ['python'], body: 'Run python to sort the file.' });
    const missing = evaluateSkillHealth(pySkill, {
      availablePrograms: [], python: { available: false }, platform: 'windows', approvedActions: ['execute', 'filesystem'],
    });
    expect(missing.status).toBe('needs-setup');
    expect(missing.reasons.join(' ')).toMatch(/Python runtime was not found/);
    expect(missing.checks.find((check) => check.id === 'python')).toMatchObject({ ok: false });

    const present = evaluateSkillHealth(pySkill, {
      availablePrograms: [], python: { available: true, version: '3.12.4' }, platform: 'windows',
      approvedActions: ['execute', 'filesystem'], model: large,
    });
    expect(present.status).toBe('ready');
    expect(present.checks.find((check) => check.id === 'python')).toMatchObject({ ok: true, detail: expect.stringMatching(/Python 3\.12\.4/) });
  });

  it('turns expired or missing OAuth into needs sign-in instead of ready', () => {
    const oauth = skill({ name: 'github-reporter', requiresSecrets: ['github-oauth'], body: 'Use the API to list repositories.' });
    const expired = evaluateSkillHealth(oauth, { secretStates: { 'github-oauth': 'expired' }, model: large });
    expect(expired.status).toBe('needs-auth');
    expect(expired.statusLabel).toBe('Needs sign-in');
    expect(expired.reasons.join(' ')).toMatch(/sign-in expired. Reconnect/);
    expect(expired.missingText).toContain('github-oauth');

    const missing = evaluateSkillHealth(oauth, { secretStates: {}, model: large });
    expect(missing.status).toBe('needs-auth');
    expect(missing.reasons.join(' ')).toMatch(/Needs sign-in or secret/);

    const revoked = evaluateSkillHealth(oauth, { secretStates: { 'github-oauth': 'revoked' }, model: large });
    expect(revoked.status).toBe('needs-auth');
    expect(revoked.reasons.join(' ')).toMatch(/access was revoked/);

    const ready = evaluateSkillHealth(oauth, { secretStates: { 'github-oauth': 'ready' }, model: large });
    expect(ready.status).toBe('ready');
  });

  it('blocks a skill on the wrong platform instead of promising it', () => {
    const win = skill({ name: 'win-only', body: 'Use `web_search` to check sources.', platforms: ['windows'] });
    const android = evaluateSkillHealth(win, { availableTools: ['web_search'], platform: 'android', model: large });
    expect(android.status).toBe('unavailable');
    expect(android.reasons.join(' ')).toMatch(/Needs the windows app/);
    expect(evaluateSkillHealth(win, { availableTools: ['web_search'], platform: 'windows', model: large }).status).toBe('ready');
  });
});

describe('skill health MCP endpoints, schemas and model fit', () => {
  const mcpSkill = skill({
    name: 'aera-close', body: 'Use the connected accounting MCP server.',
    mcpRequirements: [{ server: 'aera', tool: 'get_profit_and_loss', schemaHash: 'schema-v2', requiredParams: ['companyId', 'year'] }],
  });

  it('detects a disconnected MCP server, missing tool and wrong tool schema', () => {
    const disconnected = evaluateSkillHealth(mcpSkill, { mcpConnections: {}, model: large });
    expect(disconnected.status).toBe('needs-setup');
    expect(disconnected.reasons.join(' ')).toMatch(/MCP server aera is not connected/);
    expect(disconnected.missingText).toContain('MCP server aera');

    const wrongHash = evaluateSkillHealth(mcpSkill, {
      mcpConnections: { aera: { connected: true, tools: { get_profit_and_loss: { schemaHash: 'schema-v1', requiredParams: ['companyId', 'year'] } } } },
      model: large,
    });
    expect(wrongHash.status).toBe('unavailable');
    expect(wrongHash.reasons.join(' ')).toMatch(/schema version does not match/);
    expect(wrongHash.checks.find((check) => check.id === 'mcp-schema')).toMatchObject({ ok: false });

    const missingField = evaluateSkillHealth(mcpSkill, {
      mcpConnections: { aera: { connected: true, tools: { get_profit_and_loss: { schemaHash: 'schema-v2', requiredParams: ['companyId'] } } } },
      model: large,
    });
    expect(missingField.status).toBe('unavailable');
    expect(missingField.reasons.join(' ')).toMatch(/missing expected fields: year/);

    const missingTool = evaluateSkillHealth(mcpSkill, {
      mcpConnections: { aera: { connected: true, tools: { list_clients: { schemaHash: 'x', requiredParams: [] } } } }, model: large,
    });
    expect(missingTool.status).toBe('unavailable');
    expect(missingTool.reasons.join(' ')).toMatch(/does not expose tool get_profit_and_loss/);

    const connected = evaluateSkillHealth(mcpSkill, {
      mcpConnections: { aera: { connected: true, tools: { get_profit_and_loss: { schemaHash: 'schema-v2', requiredParams: ['companyId', 'year'] } } } },
      model: large,
    });
    expect(connected.status).toBe('ready');
  });

  it('checks a named mcp__ server connection when the skill text names it', () => {
    const named = skill({ name: 'named-mcp', body: 'Call `mcp__aera` to read the ledger.' });
    const offline = evaluateSkillHealth(named, { hasMcp: false, model: large });
    expect(offline.status).toBe('needs-setup');
    expect(offline.reasons.join(' ')).toMatch(/MCP server aera is not connected/);
    const online = evaluateSkillHealth(named, { mcpConnections: { aera: { connected: true, tools: {} } }, model: large });
    expect(online.status).toBe('ready');
  });

  it('refuses to mark tool skills ready on 1B/2B-class models and accepts larger models', () => {
    const toolSkill = skill({ name: 'web-check', body: 'Use `web_search` to check the claim.' });
    for (const small of [{ parameterBillions: 1, tier: 'tiny' as const }, { parameterBillions: 2, tier: 'small' as const }, { tier: 'small' as const }, { contextTokens: 2048 }]) {
      const health = evaluateSkillHealth(toolSkill, { availableTools: ['web_search'], model: small });
      expect(health.status).toBe('unavailable');
      expect(health.modelFit).toBe('too-small');
      expect(health.reasons.join(' ')).toMatch(/too small for a tool-using skill.*larger model/i);
    }
    expect(evaluateSkillHealth(toolSkill, { availableTools: ['web_search'], model: { parameterBillions: 1 } }).modelFit).toBe('too-small');
    const big = evaluateSkillHealth(toolSkill, { availableTools: ['web_search'], model: large });
    expect(big.modelFit).toBe('fit');
    expect(big.status).toBe('ready');
    const recipe = skill({ name: 'plain-recipe', body: 'Explain the letter in plain words.' });
    expect(evaluateSkillHealth(recipe, { model: { parameterBillions: 1 } }).status).toBe('recipe-only');
  });

  it('plans bounded tool schemas so small models do not get a massive schema list', () => {
    const many = skill({
      name: 'many-tools', body: 'Use `web_search`, `calculator`, `read_url`, `write_file`, `list_files` and `get_current_datetime`.',
    });
    const tools = ['web_search', 'calculator', 'read_url', 'write_file', 'list_files', 'get_current_datetime'];
    const tiny = planSkillTools(many, { availableTools: tools, model: { parameterBillions: 1 } });
    expect(tiny.limit).toBe(2);
    expect(tiny.toolIds.length).toBeLessThanOrEqual(2);
    expect(tiny.omitted).toBeGreaterThan(0);
    expect(tiny.fullSchemaInjected).toBe(false);
    expect(tiny.note).toMatch(/Load schemas only for/);

    const largePlan = planSkillTools(many, { availableTools: tools, model: large });
    expect(largePlan.toolIds.length).toBeLessThanOrEqual(4);
    expect(largePlan.toolIds.length).toBeGreaterThan(tiny.toolIds.length);
    expect(largePlan.fullSchemaInjected).toBe(false);
    expect(largePlan.toolIds).toContain('calculator');
    expect(largePlan.toolIds.length).toBeLessThanOrEqual(largePlan.limit);
    expect(planSkillTools(skill({ name: 'empty', body: 'No tools here.' }), { availableTools: [] }).note).toMatch(/No tool schemas/);
  });
});

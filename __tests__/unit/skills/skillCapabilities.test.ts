import { analyzeSkillCapability, defaultSkillRuntime, shortCapabilityLabel } from '../../../src/skills/skillCapabilities';
import { skillImportReadiness } from '../../../src/skills/importSkill';
import {
  formatSkillValidation, reviewSkillDeep, runSkillSmokeTest, skillDependencyGraph, skillPermissionManifest,
} from '../../../src/skills/skillValidation';
import type { ParsedSkill } from '../../../src/skills/parseSkill';
// The app loads the tool registry at startup, which registers the tool ids that skill analysis reads.
import '../../../src/services/tools/registry';

const skill = (over: Partial<ParsedSkill> & { name: string; description: string }): ParsedSkill => ({
  body: 'Do the steps.', userInvocable: true, needs: [], ...over,
});

const instructionOnly = skill({ name: 'meeting-notes', description: 'Turn notes into a summary. Use when the user pastes notes.', body: '1. List decisions.\n2. List action items.\nNever invent an owner.' });
const toolSkill = skill({ name: 'web-check', description: 'Check facts with web search. Use when facts must be verified.', body: 'Use `web_search` to check the claim.\nThen cite the result.' });
const programSkill = skill({ name: 'curl-weather', description: 'Fetch weather with curl. Use when asked for a forecast.', body: 'Run curl to fetch it.', needs: ['curl'] });
const scriptSkill = skill({ name: 'local-script', description: 'Run a helper script for parsing. Use when a file must be parsed.', body: 'Run scripts/parse.py on the file.' });
const mcpSkill = skill({ name: 'mcp-helper', description: 'Use an MCP server tool for a lookup. Use when connected.', body: 'Call the MCP server tool.' });

describe('skill capability labels separate instructions from executable needs', () => {
  it('marks plain text skills as instructions only', () => {
    const cap = analyzeSkillCapability(instructionOnly, { availableTools: [], availablePrograms: [] });
    expect(cap.kind).toBe('instructions-only');
    expect(cap.instructionOnly).toBe(true);
    expect(cap.blocked).toBe(false);
    expect(cap.label).toBe('instructions only');
    expect(cap.explanation).toMatch(/no scripts, programs or extra tools/);
  });

  it('blocks a skill whose program, script, tool or MCP server is missing, with a concrete reason', () => {
    const noCurl = analyzeSkillCapability(programSkill, { availableTools: [], availablePrograms: [] });
    expect(noCurl.blocked).toBe(true);
    expect(noCurl.missingPrograms).toEqual(['curl']);
    expect(noCurl.explanation).toContain('"curl"');
    expect(shortCapabilityLabel(noCurl)).toContain('blocked');

    const withCurl = analyzeSkillCapability(programSkill, { availableTools: [], availablePrograms: ['curl'] });
    expect(withCurl.blocked).toBe(false);
    expect(withCurl.instructionOnly).toBe(false);
    expect(withCurl.label).toContain('curl');

    const script = analyzeSkillCapability(scriptSkill, { availableTools: [], availablePrograms: ['python'] });
    expect(script.blocked).toBe(true);
    expect(script.scripts).toEqual(['scripts/parse.py']);
    expect(script.explanation).toMatch(/scripts\/parse\.py/);

    const missingTool = analyzeSkillCapability(toolSkill, { availableTools: [] });
    expect(missingTool.blocked).toBe(true);
    expect(missingTool.missingTools).toEqual(['web_search']);
    expect(missingTool.explanation).toContain('"web_search"');

    const presentTool = analyzeSkillCapability(toolSkill, { availableTools: ['web_search'] });
    expect(presentTool.blocked).toBe(false);
    expect(presentTool.instructionOnly).toBe(false);
    expect(presentTool.tools).toEqual(['web_search']);
    expect(presentTool.label).toContain('web_search');

    const mcp = analyzeSkillCapability(mcpSkill, { availableTools: [] });
    expect(mcp.blocked).toBe(true);
    expect(mcp.missingMcp).toBe(true);
    expect(mcp.explanation).toMatch(/MCP server/);

    const requiredMcp: ParsedSkill = skill({
      name: 'ledger-reader', description: 'Read the ledger. Use when the person asks for account totals.', body: 'Read the ledger totals.',
      mcpRequirements: [{ server: 'aera', tool: 'get_profit_and_loss' }],
    });
    const disconnected = analyzeSkillCapability(requiredMcp, { availableTools: [], mcpConnections: {} });
    expect(disconnected.instructionOnly).toBe(false);
    expect(disconnected.mcpServers).toContain('aera');
    expect(disconnected.missingMcp).toBe(true);
    expect(disconnected.blocked).toBe(true);
    const connected = analyzeSkillCapability(requiredMcp, {
      availableTools: [],
      mcpConnections: { aera: { connected: true, tools: { get_profit_and_loss: {} } } },
    });
    expect(connected.blocked).toBe(false);
    expect(connected.instructionOnly).toBe(false);
  });

  it('reports import readiness before promising a skill can run', () => {
    const ready = skillImportReadiness(instructionOnly, { availableTools: [], availablePrograms: [] });
    expect(ready.blocked).toBe(false);
    expect(ready.instructionOnly).toBe(true);
    expect(ready.notes[0]).toMatch(/does not install or run scripts/);
    const blocked = skillImportReadiness(programSkill, { availableTools: [], availablePrograms: [] });
    expect(blocked.blocked).toBe(true);
    expect(blocked.notes.join(' ')).toContain('"curl"');
  });

  it('uses the default runtime: no shell programs on a device without the Windows host, app tools from the registry', () => {
    const runtime = defaultSkillRuntime();
    expect(runtime.availablePrograms).toEqual([]);
    // A Windows shell does not prove node, git, curl, python or any other program is installed (F14).
    (globalThis as any).atlasHost = { shell: { run: () => undefined } };
    expect(defaultSkillRuntime().availablePrograms).toEqual([]);
    const blocked = analyzeSkillCapability(
      { name: 'needs-git', description: 'Use git to inspect a repository.', body: 'Run git status.', needs: ['git'], userInvocable: true },
      { availableTools: [], availablePrograms: defaultSkillRuntime().availablePrograms },
    );
    expect(blocked.status).toBe('needs-setup');
    expect(blocked.missingText).toBe('program git');
    // Only programs the host explicitly verified count as available.
    (globalThis as any).atlasHost = { shell: { run: () => undefined }, availablePrograms: ['git'] };
    expect(defaultSkillRuntime().availablePrograms).toEqual(['git']);
    expect(analyzeSkillCapability(
      { name: 'needs-git', description: 'Use git to inspect a repository.', body: 'Run git status.', needs: ['git'], userInvocable: true },
      defaultSkillRuntime(),
    ).status).toBe('ready');
    delete (globalThis as any).atlasHost;
    expect(Array.isArray(runtime.availableTools)).toBe(true);
    expect(runtime.hasMcp).toBe(false);
    const curl = analyzeSkillCapability(programSkill);
    expect(curl.blocked).toBe(true);
  });
});

describe('deep skill validation: dependency graph, permissions and smoke tests', () => {
  it('builds a dependency graph with availability for every node', () => {
    const graph = skillDependencyGraph(programSkill, { availableTools: [], availablePrograms: [] });
    expect(graph.nodes.map((n) => n.kind)).toEqual(expect.arrayContaining(['instructions', 'program']));
    const program = graph.nodes.find((n) => n.kind === 'program');
    expect(program).toMatchObject({ label: 'program curl', available: false });
    expect(graph.edges.length).toBe(graph.nodes.length - 1);
  });

  it('lists a permission manifest for files, network, sends and payments', () => {
    const rich = skill({
      name: 'invoice-chaser', description: 'Send payment reminders for open invoices. Use when invoices are overdue.',
      body: 'Read the file, call the payment API, then send an email to the client about the payment.', resources: [{ name: 'template.md', text: 'Hi' }],
    });
    const kinds = skillPermissionManifest(rich).map((p) => p.kind);
    expect(kinds).toEqual(expect.arrayContaining(['read-instructions', 'filesystem', 'network', 'send', 'payments']));
    const toolOnly = skill({ name: 'web-tool-only', description: 'Check with a tool. Use when facts need a source.', body: 'Use `web_search` to check the claim.' });
    expect(skillPermissionManifest(toolOnly, { availableTools: ['web_search'] }).map((p) => p.kind)).toContain('network');
  });

  it('marks an instruction-only skill functional with no executable operations', async () => {
    const result = await runSkillSmokeTest(instructionOnly, { availableTools: [], availablePrograms: [] });
    expect(result.functional).toBe(true);
    expect(result.status).toBe('functional');
    expect(result.checks.find((c) => c.id === 'smoke')?.ok).toBe(true);
    expect(result.graph.nodes.length).toBeGreaterThan(0);
  });

  it('marks a tool skill functional only after its required operations pass a smoke test', async () => {
    const runtime = { availableTools: ['web_search'], invokeTool: jest.fn(async () => ({ ok: true, detail: 'dry run ok' })) };
    const passed = await runSkillSmokeTest(toolSkill, runtime);
    expect(passed.functional).toBe(true);
    expect(passed.invokedTools).toEqual(['web_search']);
    expect(runtime.invokeTool).toHaveBeenCalledWith('web_search', {}, expect.objectContaining({ name: 'web-check' }));

    const failedTool = await runSkillSmokeTest(toolSkill, { availableTools: ['web_search'], invokeTool: async () => ({ ok: false, detail: 'provider returned 503' }) });
    expect(failedTool.functional).toBe(false);
    expect(failedTool.status).toBe('failed');
    expect(failedTool.reason).toContain('provider returned 503');

    const noRunner = await runSkillSmokeTest(toolSkill, { availableTools: ['web_search'] });
    expect(noRunner.functional).toBe(false);
    expect(noRunner.status).toBe('blocked');
    expect(noRunner.reason).toMatch(/No smoke test runner/);

    const throws = await runSkillSmokeTest(toolSkill, { availableTools: ['web_search'], invokeTool: async () => { throw new Error('boom'); } });
    expect(throws.status).toBe('failed');
    expect(throws.reason).toContain('boom');
  });

  it('never marks a blocked skill functional and does not call tools', async () => {
    const invoke = jest.fn(async () => ({ ok: true }));
    const result = await runSkillSmokeTest(programSkill, { availableTools: [], availablePrograms: [], invokeTool: invoke });
    expect(result.functional).toBe(false);
    expect(result.status).toBe('blocked');
    expect(invoke).not.toHaveBeenCalled();
  });

  it('combines format checks with deep validation in reviewSkillDeep and formats a report', async () => {
    const text = '---\nname: plain-skill\ndescription: Use when the user asks for a short plain answer about the topic.\n---\n1. Read the question.\n2. Answer in two sentences.';
    const review = await reviewSkillDeep(text, { availableTools: [], availablePrograms: [] });
    expect(review.checks.find((c) => c.id === 'frontmatter')?.ok).toBe(true);
    expect(review.smoke?.functional).toBe(true);
    expect(review.functional).toBe(true);
    const report = formatSkillValidation(review);
    expect(report).toContain('PASS smoke:');
    expect(report).toContain('STATUS: functional');
    expect(report).toContain('DEPENDENCIES:');
    const bad = await reviewSkillDeep('no header here');
    expect(bad.functional).toBe(false);
    expect(bad.checks.find((c) => c.id === 'parse')?.ok).toBe(false);
  });
});

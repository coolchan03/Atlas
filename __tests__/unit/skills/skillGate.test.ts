import { parseSkill } from '../../../src/skills/parseSkill';
import { isApiKeyName, keyUrlForSecret, safeKeyUrl, skillActivationCheck, skillKeyLink } from '../../../src/skills/skillGate';
import { useSkills } from '../../../src/skills/skillsStore';
import { pickSkill, skillSuggestions } from '../../../src/skills/selectSkills';
import { useXSearchSettings } from '../../../src/services/tools/xSearch';
import { useSearchSettings } from '../../../src/services/tools/webSearchProviders';

const skillText = (extra = '', body = 'Rewrite the message in plain words.') => `---\nname: keyed-writer\ndescription: Rewrite a message in the tone the person asks for.\n${extra}---\n${body}`;

beforeEach(() => {
  useSkills.setState({ skills: [] });
  delete (globalThis as { atlasHost?: unknown }).atlasHost;
});

describe('parseSkill metadata and credential gate', () => {
  it('reads license, platforms, secret names and a safe key link from real frontmatter', () => {
    const parsed = parseSkill(skillText('license: MIT\nplatforms: windows, android\nrequires-secrets: OPENAI_API_KEY, EXA_API_KEY\napi-key-url: https://platform.openai.com/api-keys\n'));
    expect(parsed.license).toBe('MIT');
    expect(parsed.platforms).toEqual(['windows', 'android']);
    expect(parsed.requiresSecrets).toEqual(['OPENAI_API_KEY', 'EXA_API_KEY']);
    expect(parsed.keyUrl).toBe('https://platform.openai.com/api-keys');
  });

  it('reads env requirements from skill metadata and refuses non-https key links', () => {
    const parsed = parseSkill(skillText('metadata: {"openclaw":{"requires":{"env":["TAVILY_API_KEY"]}}}\nkey-url: javascript:alert(1)\n'));
    expect(parsed.requiresSecrets).toEqual(['TAVILY_API_KEY']);
    expect(parsed.keyUrl).toBeUndefined();
    expect(safeKeyUrl('java' + 'script:alert(1)')).toBeUndefined();
    expect(safeKeyUrl('https://console.x.ai')).toBe('https://console.x.ai');
  });

  it('maps known key names to real key pages and does not invent one for unknown names', () => {
    expect(keyUrlForSecret('OPENAI_API_KEY')).toBe('https://platform.openai.com/api-keys');
    expect(keyUrlForSecret('XAI_API_KEY')).toBe('https://console.x.ai');
    expect(keyUrlForSecret('EXA_API_KEY')).toBe('https://dashboard.exa.ai');
    expect(keyUrlForSecret('PARALLEL_API_KEY')).toBe('https://platform.parallel.ai');
    expect(keyUrlForSecret('TAVILY_API_KEY')).toBe('https://app.tavily.com');
    expect(keyUrlForSecret('GITHUB_TOKEN')).toBe('https://github.com/settings/tokens');
    expect(keyUrlForSecret('ANTHROPIC_API_KEY')).toBe('https://console.anthropic.com/settings/keys');
    expect(keyUrlForSecret('GEMINI_API_KEY')).toBe('https://aistudio.google.com/apikey');
    expect(keyUrlForSecret('MISTRAL_API_KEY')).toBe('https://console.mistral.ai/api-keys');
    expect(keyUrlForSecret('NOTION_TOKEN')).toBe('https://www.notion.so/profile/integrations');
    expect(keyUrlForSecret('LINEAR_API_KEY')).toBe('https://linear.app/settings/api');
    expect(keyUrlForSecret('STRIPE_KEY')).toBe('https://dashboard.stripe.com/apikeys');
    expect(keyUrlForSecret('MYSTERY_SERVICE_KEY')).toBeUndefined();
    expect(isApiKeyName('OPENAI_API_KEY')).toBe(true);
    expect(isApiKeyName('github-oauth')).toBe(false);
  });

  it('unlocks a keyed skill from the real xAI and web-search stores', () => {
    const xaiSkill = parseSkill(skillText('requires-secrets: XAI_API_KEY\n'));
    const exaSkill = parseSkill(skillText('requires-secrets: EXA_API_KEY\n'));
    expect(skillActivationCheck(xaiSkill).allowed).toBe(false);
    expect(skillActivationCheck(exaSkill).allowed).toBe(false);
    useXSearchSettings.setState({ apiKey: 'xai-test-key' });
    useSearchSettings.setState({ keys: { exa: 'exa-test-key' } });
    try {
      expect(skillActivationCheck(xaiSkill).allowed).toBe(true);
      expect(skillActivationCheck(exaSkill).allowed).toBe(true);
    } finally {
      useXSearchSettings.setState({ apiKey: '' });
      useSearchSettings.setState({ keys: {} });
    }
  });

  it('blocks a skill that needs an API key until the runtime reports the key ready, with a get-key link', () => {
    const skill = parseSkill(skillText('requires-secrets: OPENAI_API_KEY\n'));
    const blocked = skillActivationCheck(skill);
    expect(blocked.allowed).toBe(false);
    expect(blocked.reason).toMatch(/Needs API key OPENAI_API_KEY/);
    expect(blocked.keyUrl).toBe('https://platform.openai.com/api-keys');
    expect(skillKeyLink(skill)).toEqual({ name: 'OPENAI_API_KEY', url: 'https://platform.openai.com/api-keys' });
    const ready = skillActivationCheck(skill, { secretStates: { OPENAI_API_KEY: 'ready' }, availableTools: [], availablePrograms: [] });
    expect(ready.allowed).toBe(true);
  });

  it('blocks scripts and missing programs instead of treating them as usable instructions', () => {
    const script = parseSkill(skillText('', 'Run scripts/fetch.py to collect the posts.'));
    expect(skillActivationCheck(script).allowed).toBe(false);
    const program = parseSkill(skillText('metadata: {"openclaw":{"requires":{"bins":["curl"]}}}\n', 'Run curl to fetch the page.'));
    expect(skillActivationCheck(program).allowed).toBe(false);
    expect(skillActivationCheck(program).reason).toMatch(/curl/);
  });

  it('keeps a skill with an MCP requirement off until the server, tool, schema and fields match', () => {
    const base = parseSkill(skillText('', 'Read the ledger totals.'));
    const withMcp = {
      ...base,
      mcpRequirements: [{ server: 'aera', tool: 'get_profit_and_loss', schemaHash: 'v2', requiredParams: ['companyId', 'year'] }],
    };
    expect(skillActivationCheck(withMcp, { availableTools: [], availablePrograms: [], mcpConnections: {} }).allowed).toBe(false);
    const wrongSchema = skillActivationCheck(withMcp, {
      availableTools: [], availablePrograms: [],
      mcpConnections: { aera: { connected: true, tools: { get_profit_and_loss: { schemaHash: 'v1', requiredParams: ['companyId', 'year'] } } } },
    });
    expect(wrongSchema.allowed).toBe(false);
    expect(wrongSchema.reason).toMatch(/schema/);
    const missingField = skillActivationCheck(withMcp, {
      availableTools: [], availablePrograms: [],
      mcpConnections: { aera: { connected: true, tools: { get_profit_and_loss: { schemaHash: 'v2', requiredParams: ['companyId'] } } } },
    });
    expect(missingField.allowed).toBe(false);
    expect(missingField.reason).toMatch(/missing fields: year/);
    const ready = skillActivationCheck(withMcp, {
      availableTools: [], availablePrograms: [],
      mcpConnections: { aera: { connected: true, tools: { get_profit_and_loss: { schemaHash: 'v2', requiredParams: ['companyId', 'year'] } } } },
    });
    expect(ready.allowed).toBe(true);
  });
});

describe('skills store and selection gating', () => {
  it('adds blocked skills switched off and refuses to switch them on', () => {
    const keyed = parseSkill(skillText('requires-secrets: OPENAI_API_KEY\n'));
    useSkills.getState().add(keyed);
    expect(useSkills.getState().skills[0]).toMatchObject({ name: 'keyed-writer', enabled: false });
    useSkills.getState().setEnabled('keyed-writer', true);
    expect(useSkills.getState().skills[0].enabled).toBe(false);
  });

  it('keeps a pack of mixed skills honest: only the instruction-only ones switch on', () => {
    const keyed = parseSkill(skillText('requires-secrets: OPENAI_API_KEY\n'));
    const plain = parseSkill('---\nname: plain-writer\ndescription: Rewrite a message in a calm tone when asked.\n---\nRewrite the message in a calm tone.');
    useSkills.getState().addMany([keyed, plain]);
    expect(useSkills.getState().skills.find((s) => s.name === 'keyed-writer')?.enabled).toBe(false);
    expect(useSkills.getState().skills.find((s) => s.name === 'plain-writer')?.enabled).toBe(true);
  });

  it('adds an instruction-only skill switched on and lets it match messages', () => {
    const plain = parseSkill('---\nname: plain-rewriter\ndescription: Rewrite a message in a calm tone when asked.\n---\nRewrite the message in a calm tone. Use short sentences.');
    useSkills.getState().add(plain);
    expect(useSkills.getState().skills[0].enabled).toBe(true);
    const stored = useSkills.getState().skills;
    expect(pickSkill('/plain-rewriter hi', stored)?.name).toBe('plain-rewriter');
    expect(skillSuggestions('/', stored).map((s) => s.name)).toEqual(['plain-rewriter']);
  });

  it('does not let a blocked skill match or show in slash suggestions even if an old store enabled it', () => {
    const keyed = { ...parseSkill(skillText('requires-secrets: OPENAI_API_KEY\n')), enabled: true, addedAt: 1 };
    expect(pickSkill('/keyed-writer hi', [keyed])).toBeUndefined();
    expect(skillSuggestions('/', [keyed])).toEqual([]);
  });
});

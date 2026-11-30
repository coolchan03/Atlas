/**
 * The AI's tool layer, tested the way chat uses it: tools are found by what is needed, calls are checked before they run, the AI can write
 * a tool, test it, save it and find it again, and nothing it writes can crash Atlas or reach beyond the sandbox. Real registry, sandbox,
 * artifact store and tool executor; the only fakes are the phone's file system and the Alert that asks the person.
 */
import { Alert } from 'react-native';
import { installNativeBoundary } from '../harness/nativeBoundary';

const load = () => ({
  tools: require('../../src/aitools/registry'),
  user: require('../../src/aitools/userTools'),
  validate: require('../../src/aitools/validate'),
  store: require('../../src/artifacts/store').useArtifacts,
  chat: require('../../src/services/tools'),
  relevant: require('../../src/services/tools/relevantTools'),
});
beforeEach(() => { jest.resetModules(); installNativeBoundary({ fs: true }); jest.restoreAllMocks(); });

const MORTGAGE = 'const r = input.rate / 100 / 12; const n = input.years * 12; return input.principal * r / (1 - Math.pow(1 + r, -n));';
const MORTGAGE_TESTS = [{ input: { principal: 200000, rate: 5, years: 30 }, expected: 1073.6432460242797 }, { input: { principal: 1200, rate: 0.000001, years: 1 }, expected: 100.0000004 }];
const draft = (over: Record<string, unknown> = {}) => ({ name: 'mortgage_payment', description: 'Monthly payment on a fixed-rate mortgage.', code: MORTGAGE, input: { principal: { type: 'number' as const, required: true }, rate: { type: 'number' as const, required: true }, years: { type: 'number' as const, required: true } }, tests: MORTGAGE_TESTS.slice(0, 1), ...over });
const run = (chat: any, name: string, args: Record<string, unknown>, projectId?: string) => chat.executeToolCall({ name, arguments: args, context: { projectId } });
const answer = (button: string) => jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => { buttons?.find((b) => b.text === button)?.onPress?.(); });

describe('checking arguments before anything runs', () => {
  const schema = { amount: { type: 'number' as const, required: true, min: 0 }, years: { type: 'integer' as const, max: 50 }, kind: { type: 'string' as const, enum: ['a', 'b'] }, items: { type: 'array' as const, items: { type: 'number' as const } }, on: { type: 'boolean' as const } };
  it('repairs what small models get slightly wrong, and ignores extra properties', () => {
    const { validate } = load();
    expect(validate.validateArgs(schema, { amount: '300,000', years: '30', kind: 'a', items: '[1, "2", 3]', on: 'true', extra: 'ignored' })).toEqual({ ok: true, value: { amount: 300000, years: 30, kind: 'a', items: [1, 2, 3], on: true } });
    expect(validate.validateArgs(schema, '{"amount": "$1,200.50"}')).toEqual({ ok: true, value: { amount: 1200.5 } });
  });
  it('says exactly what is wrong, all at once, in words the model can act on', () => {
    const { validate } = load();
    const r = validate.validateArgs(schema, { years: 2.5, kind: 'z', items: 'nope', on: 'maybe' });
    expect(r.ok).toBe(false);
    expect(r.errors).toEqual(expect.arrayContaining(['amount: is required (number)', 'years: must be a whole number', 'kind: must be one of a, b', 'items: must be a list', 'on: must be true or false']));
    expect(validate.validateArgs(schema, { amount: -5 }).errors).toEqual(['amount: must be at least 0']);
    expect(validate.validateArgs(schema, '[1,2]').errors).toEqual(['The arguments must be an object of named values.']);
  });
});

describe('finding and calling the built-in tools', () => {
  it('finds a tool from what is asked for, even when it does not use the tool\'s name', async () => {
    const { tools } = load();
    expect(tools.findTools('what is the monthly payment on a mortgage')[0].name).toBe('loan_calculator');
    expect(tools.findTools('convert 5 miles to kilometers')[0].name).toBe('convert_units');
    expect(tools.findTools('average and standard deviation of these numbers')[0].name).toBe('stats');
    expect(tools.findTools('how many business days until the deadline')[0].name).toBe('date_math');
    expect(tools.findTools('is my startup profitable, break even')[0].name).toBe('unit_economics');
    expect(tools.findTools('zzzz qqqq')).toEqual([]);
    expect(tools.findTools('calculator', 2)).toHaveLength(2); // never more than asked for
    expect(tools.findTools('calculator', 10).length).toBeGreaterThan(2);
  });

  it('calls a tool and returns an exact, tidy result', async () => {
    const { tools } = load();
    const loan = await tools.callTool('loan_calculator', { principal: '200,000', annualRatePercent: 5, years: 30 });
    expect(loan.ok && (loan.result as any)).toMatchObject({ payment: 1073.64, periods: 360, totalInterest: 186511.57 });
    expect((await tools.callTool('convert_units', { value: 100, from: 'celsius', to: 'fahrenheit' }))).toEqual({ ok: true, result: { value: 100, from: 'celsius', to: 'fahrenheit', result: 212 } });
    expect((await tools.callTool('date_math', { operation: 'add_business_days', date: '2024-03-15', amount: 1 }))).toEqual({ ok: true, result: { date: '2024-03-18', weekday: 'Monday' } });
    const stats = await tools.callTool('stats', { operation: 'describe', values: '[2,4,4,4,5,5,7,9]' });
    expect(stats.ok && (stats.result as any).mean).toBe(5);
  });

  it('explains a bad call instead of failing: unknown tool, bad arguments, bad values', async () => {
    const { tools } = load();
    const unknown = await tools.callTool('mortgage', {});
    expect(unknown).toMatchObject({ ok: false });
    expect((unknown as any).error).toMatch(/There is no tool called "mortgage"\. Did you mean: .*loan_calculator/);
    const bad = await tools.callTool('loan_calculator', { principal: 'lots', years: 30 });
    expect((bad as any).error).toMatch(/principal: must be a number; annualRatePercent: is required/);
    expect((bad as any).error).toMatch(/It takes: loan_calculator:/);
    expect((await tools.callTool('convert_units', { value: 1, from: 'kg', to: 'km' }) as any).error).toMatch(/Cannot convert mass/);
    expect((await tools.callTool('stats', { operation: 'bogus' }) as any).error).toMatch(/must be one of describe, correlation/);
    expect((await tools.callTool('stats', { operation: 'correlation', x: [1, 2] }) as any).error).toMatch(/y is required/);
  });

  it('keeps long results short for a small model', async () => {
    const { tools } = load();
    const csv = `a,b\n${Array.from({ length: 3000 }, (_x, i) => `row${i},${i}`).join('\n')}`;
    const r = await tools.callTool('table_tools', { operation: 'to_json', csv });
    expect(r.ok && JSON.stringify(r.result).length).toBeLessThan(6500);
    const profile = await tools.callTool('table_tools', { operation: 'profile', csv });
    expect(profile.ok && (profile.result as any)).toMatchObject({ rowCount: 3000, columnCount: 2 });
    expect(JSON.stringify((profile as any).result).length).toBeLessThan(2000); // 3,000 rows described in a few hundred words
  });
});

describe('keeping a looping model under control', () => {
  it('refuses the same failing call a third time, and says to change approach', async () => {
    const { tools } = load();
    tools.resetToolGuards();
    const call = () => tools.callTool('convert_units', { value: 1, from: 'kg', to: 'km' });
    expect((await call() as any).error).toMatch(/Cannot convert/);
    expect((await call() as any).error).toMatch(/Cannot convert/);
    expect((await call() as any).error).toMatch(/already failed twice/);
    expect((await tools.callTool('convert_units', { value: 1, from: 'kg', to: 'lb' })).ok).toBe(true); // a different call is fine
  });
  it('stops a flood of calls', async () => {
    const { tools } = load();
    tools.resetToolGuards();
    let stopped = '';
    for (let i = 0; i < 60; i++) { const r = await tools.callTool('stats', { operation: 'describe', values: [i, i + 1] }); if (!r.ok) { stopped = r.error; break; } }
    expect(stopped).toMatch(/Too many tool calls/);
  });
});

describe('tools the AI writes', () => {
  it('saves a working tool with its tests, finds it again by what it does, and uses it', async () => {
    const { user, tools, store } = load();
    const saved = user.saveUserTool(draft());
    expect(saved).toMatchObject({ ok: true, version: 1, created: true, tested: true });
    expect(store.getState().artifacts[0]).toMatchObject({ kind: 'tool', title: 'mortgage_payment' });
    expect(tools.findTools('monthly payment on a fixed rate mortgage', 2).map((s: any) => s.name).sort()).toEqual(['loan_calculator', 'mortgage_payment']); // both fit: the AI sees its own earlier tool beside the built-in one
    expect(tools.findTools('mortgage_payment').map((s: any) => s.name)).toContain('mortgage_payment');
    const r = await tools.callTool('mortgage_payment', { principal: '250,000', rate: 6, years: 30 });
    expect(r.ok && (r.result as number)).toBeCloseTo(1498.88, 2); // the standard figure for this loan
  });

  it('does not save a tool whose tests fail, or whose code is broken, and says why', () => {
    const { user, store } = load();
    const wrong = user.saveUserTool(draft({ tests: [{ input: { principal: 100, rate: 5, years: 1 }, expected: 12 }] }));
    expect(wrong.ok).toBe(false);
    expect(wrong.errors[0]).toMatch(/Test 1: with \{"principal":100,"rate":5,"years":1\} it should give 12 but gave 8\.5/);
    const broken = user.saveUserTool(draft({ code: 'return input.x +;' }));
    expect(broken.errors[0]).toMatch(/Test 1: .* failed: The tool's code has a mistake/);
    const endless = user.saveUserTool(draft({ code: 'while (true) {}' }));
    expect(endless.errors[0]).toMatch(/ran too long/);
    expect(store.getState().artifacts).toHaveLength(0); // nothing half-saved
  });

  it('checks the name, the description and the size, and will not shadow a tool that comes with Atlas', () => {
    const { user } = load();
    expect(user.saveUserTool(draft({ name: 'Bad Name' })).errors[0]).toMatch(/3 to 40 characters: lowercase/);
    expect(user.saveUserTool(draft({ name: 'stats' })).errors[0]).toMatch(/already the name of a tool that comes with Atlas|name of a tool that already comes/);
    expect(user.saveUserTool(draft({ name: 'run_code' })).ok).toBe(false);
    expect(user.saveUserTool(draft({ description: 'short' })).errors[0]).toMatch(/description/);
    expect(user.saveUserTool(draft({ code: 'x'.repeat(30_000) })).errors[0]).toMatch(/no longer than 20000/);
  });

  it('saves a tool with no tests but says it is untested, and still rejects code that does not parse', () => {
    const { user } = load();
    expect(user.saveUserTool(draft({ tests: [] }))).toMatchObject({ ok: true, tested: false });
    expect(user.saveUserTool(draft({ name: 'other_tool', tests: [], code: 'let = ;' })).ok).toBe(false);
  });

  it('keeps versions: a second save of the same name is the next version, and the person can go back', () => {
    const { user, store } = load();
    user.saveUserTool(draft());
    const v2 = user.saveUserTool(draft({ description: 'Monthly mortgage payment, version two.', code: `${MORTGAGE} // v2` }));
    expect(v2).toMatchObject({ ok: true, version: 2, created: false });
    const a = store.getState().artifacts[0];
    expect(a.versions).toHaveLength(1);
    expect(JSON.parse(a.data).version).toBe(2);
    store.getState().restore(a.id, 0);
    expect(JSON.parse(store.getState().get(a.id).data).version).toBe(1);
    expect(store.getState().get(a.id).versions).toHaveLength(1); // the version just left is kept, so going back can be undone
  });

  it('can be switched off, renamed, edited and deleted from the tools screen', async () => {
    const { user, tools, store } = load();
    const { artifact } = user.saveUserTool(draft());
    user.setToolEnabled(artifact.id, false);
    expect(tools.findTools('mortgage_payment').map((s: any) => s.name)).not.toContain('mortgage_payment');
    expect((await tools.callTool('mortgage_payment', {}) as any).error).toMatch(/There is no tool called/);
    user.setToolEnabled(artifact.id, true);
    expect(user.renameTool(artifact.id, 'stats')).toMatch(/already a tool name/);
    expect(user.renameTool(artifact.id, 'Bad')).toMatch(/lowercase/);
    expect(user.renameTool(artifact.id, 'home_loan_payment')).toBeNull();
    expect((await tools.callTool('home_loan_payment', { principal: 200000, rate: 5, years: 30 })).ok).toBe(true);
    expect(user.editToolCode(artifact.id, 'return 1;')).toMatch(/should give 1073\.64/); // a change that breaks its tests is refused
    expect(user.editToolCode(artifact.id, `${MORTGAGE}\n// tidied`)).toBeNull();
    expect(JSON.parse(store.getState().get(artifact.id).data).version).toBe(2);
    user.removeTool(artifact.id);
    expect(store.getState().get(artifact.id)).toBeUndefined();
    expect((await tools.callTool('home_loan_payment', {}) as any).error).toMatch(/There is no tool called/);
  });

  it('cannot be used to get out: a tool\'s code runs in the sandbox, whatever it says', async () => {
    const { user, tools } = load();
    for (const [i, code] of ['return process.env', 'return this.constructor.constructor("return process")()', 'return [].constructor.constructor("return 1")()', 'return globalThis'].entries()) {
      const saved = user.saveUserTool(draft({ name: `attack_${i}`, code, tests: [] }));
      if (!saved.ok) continue;
      const r = await tools.callTool(`attack_${i}`, {});
      expect(r.ok).toBe(false);
    }
    const safe = user.saveUserTool(draft({ name: 'safe_one', code: 'return typeof process', tests: [{ input: {}, expected: 'undefined' }] }));
    expect(safe.ok).toBe(true);
  });

  it('survives a crash in a tool\'s code, a result it cannot return, and input it cannot read', async () => {
    const { user, tools } = load();
    user.saveUserTool(draft({ name: 'thrower', code: 'throw new Error("deliberate")', input: {}, tests: [] }));
    expect((await tools.callTool('thrower', {}) as any).error).toMatch(/deliberate/);
    user.saveUserTool(draft({ name: 'looper', code: 'if (input.go) { while (true) {} } return 1', input: { go: { type: 'boolean' as const } }, tests: [{ input: {}, expected: 1 }] }));
    expect((await tools.callTool('looper', { go: true }) as any).error).toMatch(/ran too long/);
    expect((await tools.callTool('looper', {})).ok).toBe(true); // and the app carries on
  });

  it('reads the ways the AI writes a tool\'s inputs', () => {
    const { user } = load();
    expect(user.normalizeInputs('{"a": "number", "b": "string?"}')).toEqual({ input: { a: { type: 'number', required: true }, b: { type: 'string', required: false } } });
    expect(user.normalizeInputs([{ name: 'x', type: 'integer', description: 'count', required: true }])).toEqual({ input: { x: { type: 'integer', description: 'count', required: true } } });
    expect(user.normalizeInputs(undefined)).toEqual({ input: {} });
    expect(user.normalizeInputs('{"a": "float"}')).toEqual({ error: expect.stringMatching(/unknown type "float"/) });
    expect(user.normalizeInputs('not json')).toEqual({ error: expect.stringMatching(/JSON object/) });
    expect(user.normalizeInputs({ '1bad': 'number' })).toEqual({ error: expect.stringMatching(/not a usable input name/) });
  });
});

describe('the four tools the chat is given', () => {
  it('finds, uses, runs code and makes a tool, through the same executor as every other chat tool', async () => {
    const { chat } = load();
    const found = await run(chat, 'find_tools', { query: 'loan payment' });
    expect(found.error).toBeUndefined();
    expect(found.content).toMatch(/^loan_calculator: .* Inputs: principal \(number, required\)/);
    expect((await run(chat, 'find_tools', { query: 'zzzz' })).content).toMatch(/No tool matches that/);

    const used = await run(chat, 'use_tool', { name: 'loan_calculator', args: '{"principal": 200000, "annualRatePercent": 5, "years": 30}' });
    expect(JSON.parse(used.content).payment).toBe(1073.64);

    const code = await run(chat, 'run_code', { code: 'console.log("n =", input.values.length); input.values.reduce((a, b) => a + b, 0) / input.values.length', input: { values: [2, 4, 9] } });
    expect(JSON.parse(code.content)).toEqual({ result: 5, printed: ['n = 3'] });

    const made = await run(chat, 'create_tool', { name: 'tip_calculator', description: 'Tip and total for a bill.', inputs: { bill: 'number', percent: 'number' }, code: 'const tip = input.bill * input.percent / 100; return { tip, total: input.bill + tip };', tests: [{ input: { bill: 80, percent: 15 }, expected: { tip: 12, total: 92 } }] });
    expect(made.content).toMatch(/Saved "tip_calculator" \(version 1\)\. Its tests passed\./);
    const again = await run(chat, 'use_tool', { name: 'tip_calculator', args: { bill: 40, percent: 20 } });
    expect(JSON.parse(again.content)).toEqual({ tip: 8, total: 48 });
    expect((await run(chat, 'find_tools', { query: 'tip' })).content).toMatch(/tip_calculator/);
  });

  it('turns every problem into a message for the model, never a crash', async () => {
    const { chat } = load();
    expect((await run(chat, 'run_code', { code: 'while (true) {}' })).error).toMatch(/limit error: .*steps/);
    expect((await run(chat, 'run_code', { code: 'let x = ;' })).error).toMatch(/syntax error: .*Fix the code/);
    expect((await run(chat, 'run_code', { code: 'process.exit()' })).error).toMatch(/runtime error: process is not defined/);
    expect((await run(chat, 'run_code', {})).content).toBeDefined();
    expect((await run(chat, 'use_tool', { name: 'nope' })).error).toMatch(/There is no tool called "nope"/);
    expect((await run(chat, 'use_tool', {})).error).toBeDefined();
    expect((await run(chat, 'create_tool', { name: 'bad name', description: 'A tool that is not valid.', code: 'return 1' })).error).toMatch(/The tool was not saved:\n.*3 to 40 characters/);
    expect((await run(chat, 'create_tool', { name: 'ok_name', description: 'A tool with bad inputs.', code: 'return 1', inputs: '{"a": "float"}' })).error).toMatch(/unknown type "float"/);
    expect((await run(chat, 'create_tool', { name: 'ok_name', description: 'A tool with bad tests.', code: 'return 1', tests: '{"not": "a list"}' })).error).toMatch(/tests must be a list/);
  });

  it('is offered for requests that need exact calculation, and left out of ordinary conversation', () => {
    const { relevant } = load();
    const enabled = ['find_tools', 'use_tool', 'run_code', 'create_tool', 'remember'];
    const pick = (m: string) => relevant.relevantTools(m, enabled);
    expect(pick('What would the monthly payment be on a $300,000 mortgage at 6.5%?')).toEqual(expect.arrayContaining(['find_tools', 'use_tool']));
    expect(pick('Write a script to parse this CSV and sort it')).toContain('run_code');
    expect(pick('Make a tool that converts recipes between cups and grams')).toContain('create_tool');
    expect(pick('Tell me a story about a dragon')).toEqual([]);
    expect(pick('How are you today?')).toEqual([]);
  });

  it('is on by default for new installs, and older installs get it once', () => {
    const { chat } = load();
    const { COMPUTE_TOOL_IDS } = require('../../src/aitools/definitions');
    expect(chat.AVAILABLE_TOOLS.map((t: any) => t.name)).toEqual(expect.arrayContaining(COMPUTE_TOOL_IDS));
    const { useAppStore } = require('../../src/stores/appStore');
    expect(useAppStore.getState().settings.enabledTools).toEqual(expect.arrayContaining(COMPUTE_TOOL_IDS));
    const merged = useAppStore.persist.getOptions().merge({ settings: { enabledTools: ['web_search'], studyToolsAdded: true, stepsToolAdded: true } }, useAppStore.getState());
    expect(merged.settings.enabledTools).toEqual(expect.arrayContaining(['web_search', ...COMPUTE_TOOL_IDS]));
    expect(merged.settings.computeToolsAdded).toBe(true);
    const again = useAppStore.persist.getOptions().merge({ settings: { enabledTools: ['web_search'], studyToolsAdded: true, stepsToolAdded: true, computeToolsAdded: true } }, useAppStore.getState());
    expect(again.settings.enabledTools).not.toContain('run_code'); // someone who switched them off is not switched back on
  });
});

describe('files the person allows', () => {
  async function seed(): Promise<string> {
    const mod = require('react-native-fs');
    const RNFS = mod.default ?? mod;
    for (const target of [mod, RNFS]) target.ExternalDirectoryPath = '/storage/emulated/0/Android/data/ai.atlas/files'; // the fake file system has no external folder
    const dt = require('../../src/atlasTools/deviceTools');
    const path = `${await dt.workspaceDir()}/sales.csv`;
    await RNFS.writeFile(path, 'region,sales\nEast,100\nWest,50\nEast,200\n', 'utf8');
    return path;
  }

  it('asks first, and gives the code the text of the file only if the person says yes', async () => {
    const { chat } = load();
    const path = await seed();
    const no = answer('Deny');
    const denied = await run(chat, 'run_code', { code: 'files[Object.keys(files)[0]].length', files: [path] });
    expect(denied.error).toMatch(/did not allow the files to be read/);
    expect(no).toHaveBeenCalledWith('Let this code read files?', expect.stringContaining(path), expect.anything(), expect.anything());
    jest.restoreAllMocks();
    answer('Allow');
    const ok = await run(chat, 'run_code', { code: 'const t = files[Object.keys(files)[0]]; t.split("\\n").length', files: [path] });
    expect(JSON.parse(ok.content).result).toBe(5);
    const grouped = await run(chat, 'use_tool', { name: 'table_tools', args: { operation: 'group', file: path, groupColumn: 'region', valueColumn: 'sales' }, files: [path] });
    expect(JSON.parse(grouped.content)).toEqual([{ group: 'East', result: 300, rows: 2 }, { group: 'West', result: 50, rows: 1 }]);
  });

  it('cannot reach files outside the allowed storage, whatever path it is given', async () => {
    const { chat } = load();
    answer('Allow');
    const r = await run(chat, 'run_code', { code: 'Object.keys(files)', files: ['../../etc/passwd'] });
    expect(r.error ?? r.content).toMatch(/not allowed|Invalid|\{"result":\[/);
    expect(JSON.stringify(r)).not.toContain('root:');
  });

  it('never lets the code read a file itself: there is no way to ask for one from inside', async () => {
    const { chat } = load();
    for (const code of ['readFile("/x")', 'require("fs").readFileSync("/x")', 'fetch("file:///x")', 'files.read("/x")']) expect((await run(chat, 'run_code', { code })).error).toBeDefined();
  });
});

describe('artifacts: the store the tools live in', () => {
  it('searches, favourites, duplicates, lists recent items and keeps its history short', () => {
    const { store } = load();
    const s = store.getState();
    const a = s.create({ kind: 'document', title: 'Budget notes', data: '{"v":1}', projectId: 'p1' });
    const b = s.create({ kind: 'sheet', title: 'Budget sheet', data: '{}' });
    expect(store.getState().find({ text: 'budget' }).map((x: any) => x.title).sort()).toEqual(['Budget notes', 'Budget sheet']);
    expect(store.getState().find({ kind: 'sheet' })).toHaveLength(1);
    expect(store.getState().find({ projectId: 'p1' })[0].id).toBe(a.id);
    store.getState().setFavorite(b.id, true);
    expect(store.getState().get(b.id).favorite).toBe(true);
    const copy = store.getState().duplicate(a.id);
    expect(copy).toMatchObject({ title: 'Budget notes (copy)', projectId: 'p1' });
    expect(copy.id).not.toBe(a.id);
    store.getState().open(b.id);
    expect(store.getState().recent(5).map((x: any) => x.id)).toEqual([b.id]);
    for (let i = 0; i < 15; i++) store.getState().update(a.id, { data: `{"v":${i + 2}}` });
    expect(store.getState().get(a.id).versions).toHaveLength(10);
    store.getState().setDisabled(b.id, true);
    expect(store.getState().find({ kind: 'sheet' })).toHaveLength(0);
    expect(store.getState().find({ kind: 'sheet', includeDisabled: true })).toHaveLength(1);
  });
  it('is saved on the phone and included in backups', () => {
    const { RESTORABLE_STORE_KEYS, NOT_BACKED_UP } = require('../../src/atlasTools/backupKeys');
    expect(RESTORABLE_STORE_KEYS.has('atlas-artifacts')).toBe(true);
    expect(Object.keys(NOT_BACKED_UP)).not.toContain('atlas-artifacts');
    expect(require('../../src/atlasTools/storeRegistry').persistedStoreKeys()).toContain('atlas-artifacts');
  });
});

it('judges a tool that prints while it works on what it returns', () => {
  jest.resetModules();
  require('../harness/nativeBoundary').installNativeBoundary({ fs: true });
  const user = require('../../src/aitools/userTools');
  const r = user.saveUserTool({ name: 'noisy_double', description: 'Doubles a number and says so.', code: 'console.log("doubling"); return input.n * 2;', input: { n: { type: 'number', required: true } }, tests: [{ input: { n: 4 }, expected: 8 }] });
  expect(r.ok).toBe(true);
});

it('checks an edit of a tool that has no tests as carefully as a new tool', () => {
  jest.resetModules();
  require('../harness/nativeBoundary').installNativeBoundary({ fs: true });
  const user = require('../../src/aitools/userTools');
  const store = require('../../src/artifacts/store').useArtifacts;
  const saved = user.saveUserTool({ name: 'no_tests_tool', description: 'A tool saved without tests.', code: 'return 1;', input: {} });
  expect(saved.ok).toBe(true);
  const id = saved.artifact.id;
  expect(user.editToolCode(id, 'retur x +')).toMatch(/The code has a mistake/);
  expect(user.editToolCode(id, '   ')).toMatch(/must be present/);
  expect(user.editToolCode(id, `return "${'x'.repeat(21000)}";`)).toMatch(/no longer than/);
  expect(JSON.parse(store.getState().get(id).data).code).toBe('return 1;'); // nothing bad was saved
  expect(user.editToolCode(id, 'return 2;')).toBeNull();
});

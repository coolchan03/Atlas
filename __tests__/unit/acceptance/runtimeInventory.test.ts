/** Audit A14 / sections D-G: runtime inventory extraction and UNVERIFIED acceptance ledger. */
const inv = require('../../../scripts/audit/runtime-inventory.cjs');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

/** Minimal RFC 4180 line parser for the CSV assertions (quoted cells can hold commas and quotes). */
function csvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i += 1; } else quoted = false; } else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out;
}

describe('runtime inventory script', () => {
  it('extracts JSX press/change/submit/gesture handlers and their labels', () => {
    const source = [
      'export const X = () => (',
      '  <View>',
      '    <TouchableOpacity accessibilityLabel="Save the note" onPress={() => save(note)}>',
      '      <Text>Save</Text>',
      '    </TouchableOpacity>',
      '    <TextInput testID="note-input" onChangeText={(text) => setNote(text)} onSubmitEditing={sendNote} />',
      '    <Pressable onLongPress={openMenu} onSwipe={swipe} />',
      '  </View>',
      ');',
      'const responder = { onPanResponderRelease: () => finish() };',
    ].join('\n');
    const jsx = inv.extractJsxActions(source, 'src/example.tsx');
    expect(jsx.map((a: { prop: string }) => a.prop)).toEqual(['onPress', 'onChangeText', 'onSubmitEditing', 'onLongPress', 'onSwipe']);
    expect(jsx[0]).toMatchObject({ label: 'Save the note', handler: '() => save(note)', line: 3 });
    expect(jsx[1]).toMatchObject({ label: 'note-input', handler: '(text) => setNote(text)' });
    const pan = inv.extractPanActions(source, 'src/example.tsx');
    expect(pan).toHaveLength(1);
    expect(pan[0]).toMatchObject({ prop: 'onPanResponderRelease', kind: 'gesture' });
  });

  it('keeps nested JSX handlers off the outer element and reads full arrow blocks', () => {
    const source = [
      'export const X = () => (',
      '  <FlatList renderItem={({ item }) => (',
      '    <TouchableOpacity testID="row" onPress={() => pick(item.id)}><Text>{item.title}</Text></TouchableOpacity>',
      '  )} />',
      ');',
      'const r = { onPanResponderGrant: () => { start(); run(); } };',
    ].join('\n');
    const jsx = inv.extractJsxActions(source, 'src/example.tsx');
    expect(jsx.filter((a: { prop: string }) => a.prop === 'onPress')).toHaveLength(1);
    expect(jsx.find((a: { prop: string }) => a.prop === 'onPress')).toMatchObject({ target: 'TouchableOpacity', testId: 'row', handler: '() => pick(item.id)' });
    expect(new Set(jsx.map((a: { id: string }) => a.id)).size).toBe(jsx.length);
    const pan = inv.extractPanActions(source, 'src/example.tsx');
    expect(pan[0].handler).toBe('() => { start(); run(); }');
  });

  it('separates implementation from verification when it classifies handlers', () => {
    expect(inv.actionImplementation('() => save()')).toBe('implemented');
    expect(inv.actionImplementation('() => { save(); close(); }')).toBe('implemented');
    expect(inv.actionImplementation('() => undefined')).toBe('missing');
    expect(inv.actionImplementation('() => {}')).toBe('missing');
    expect(inv.actionImplementation('() => { /* TODO */ }')).toBe('missing');
    expect(inv.actionImplementation('(inline)')).toBe('missing');
    expect(inv.actionImplementation('() => placeholder()')).toBe('partial');
    expect(inv.actionImplementation('() => placeholderAction()')).toBe('implemented');
  });

  it('follows prefix, ID-set and spec routes in the tool dispatcher', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-tools-'));
    const write = (rel: string, text: string) => {
      const file = path.join(root, rel);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text);
    };
    write('src/specs.ts', [
      "const defs = [",
      "  { id: 'browse_one', name: 'browse_one', displayName: 'One' },",
      "  { id: 'work_one', name: 'work_one', displayName: 'Two' },",
      "  { id: 'extra_one', name: 'extra_one', displayName: 'Three' },",
      "  { id: 'plain_one', name: 'plain_one', displayName: 'Four' },",
      "  { id: 'unhandled_tool', name: 'unhandled_tool', displayName: 'Five' },",
      '];',
    ].join('\n'));
    write('src/services/tools/workSpecs.ts', "export const WORK_SPECS = [{ id: 'work_one', name: 'work_one', displayName: 'Two' }];\n");
    write('src/services/tools/workTools.ts', "import { WORK_SPECS } from './workSpecs';\nexport const WORK_TOOL_IDS = new Set(WORK_SPECS.map((s) => s.id));\n");
    write('src/services/tools/extraTools.ts', "export const EXTRA_TOOL_IDS = new Set(['extra_one']);\n");
    write('src/services/tools/handlers.ts', [
      "import { WORK_TOOL_IDS } from './workTools';",
      "import { EXTRA_TOOL_IDS } from './extraTools';",
      'export function run(call: { name: string }) {',
      "  if (call.name.startsWith('browse_')) return 'browser';",
      '  if (WORK_TOOL_IDS.has(call.name)) return \'work\';',
      '  if (EXTRA_TOOL_IDS.has(call.name)) return \'extra\';',
      "  if (call.name === 'plain_one') return 'plain';",
      '  return null;',
      '}',
    ].join('\n'));
    try {
      const handled = inv.toolHandlerIds(root);
      expect(handled).toEqual(['browse_one', 'extra_one', 'plain_one', 'work_one']);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('builds a complete inventory of the real project and marks every row UNVERIFIED', () => {
    const root = path.resolve(__dirname, '..', '..', '..');
    const inventory = inv.buildInventory(root, { commit: 'test-commit', generatedAt: '2026-12-26T00:00:00.000Z' });
    expect(inventory.commit).toBe('test-commit');
    expect(inventory.summary.routes).toBeGreaterThan(100);
    expect(inventory.summary.actions).toBeGreaterThan(1000);
    expect(inventory.summary.tools).toBeGreaterThan(50);
    expect(inventory.summary.packCount).toBe(14);
    expect(inventory.summary.packSkills).toBe(589);
    expect(inventory.routes.every((r: { q1: string; windows: string; android: string; web: string }) =>
      r.q1 === 'UNVERIFIED' && r.windows === 'UNVERIFIED' && r.android === 'UNVERIFIED' && r.web === 'UNVERIFIED')).toBe(true);
    expect(inventory.actions.every((a: { actualResult: string; evidence: string; q2: string }) =>
      a.actualResult === 'UNVERIFIED' && a.evidence === 'NONE' && a.q2 === 'UNVERIFIED')).toBe(true);
    expect(inventory.ipc.handlers.length).toBeGreaterThan(20);
    expect(inventory.keyboardShortcuts.length).toBeGreaterThan(10);
    expect(inventory.limitations.join(' ')).toMatch(/Static source extraction only/);
    expect(inv.checkInventory(inventory).ok).toBe(true);
    // Coverage ledger additions: agents, widgets, menus, pack-skill entries and static flags.
    expect(inventory.agents.length).toBe(10);
    expect(inventory.agents.every((a: { implementation: string }) => a.implementation === 'implemented')).toBe(true);
    expect(inventory.widgets.length).toBeGreaterThan(5);
    expect(inventory.widgets.some((w: { id: string; kind: string }) => w.id === 'calculator' && w.kind === 'host-widget')).toBe(true);
    expect(inventory.menus.some((m: { menu: string; label: string }) => m.menu === 'File' && m.label === 'New Chat')).toBe(true);
    expect(inventory.menus.some((m: { menu: string; label: string }) => m.menu === 'Main tab long press' && m.label === 'Search')).toBe(true);
    expect(inventory.skills.packs.skills.length).toBe(589);
    expect(inventory.summary.ledgerRows).toBeGreaterThan(inventory.summary.actions);
    expect(inventory.summary.verification).toEqual({ untested: inventory.summary.ledgerRows, passed: 0, failed: 0, blocked: 0 });
    expect(inventory.summary.implementation.missing).toBe(inventory.gaps.emptyCallbacks.length);
    expect(inventory.gaps.duplicateActionIds).toEqual([]);
    expect(inventory.runtimeReach.compared).toBe(false);
    expect(inventory.routes.every((r: { implementation: string; runtimeReached: string }) => r.implementation === 'implemented' && r.runtimeReached === 'UNVERIFIED')).toBe(true);
    expect(inv.checkInventory(inventory).errors).toEqual([]);
  });

  it('writes CSV rows with every platform and contract cell UNVERIFIED or NONE', () => {
    const inventory = {
      routes: [{ route: 'Chat' }], tools: ['calculator'], skills: { builtin: ['summarize'], packs: { packs: [] } }, ipc: { handlers: [] }, keyboardShortcuts: [],
      actions: [{ kind: 'jsx', route: 'Chat', label: 'Save, "send"', intent: 'Save, "send"', file: 'src/Chat.tsx', line: 10, prop: 'onPress', handler: '() => go("x")' }],
    };
    const csv = inv.inventoryToCsv(inventory);
    const lines = csv.trim().split('\n');
    expect(lines[0]).toContain('q1_user_expectation');
    expect(lines[0]).toContain('q3_dependency_closure');
    expect(lines).toHaveLength(5);
    expect(lines[4]).toContain('"Save, ""send"""');
    expect(lines[4]).toContain('UNVERIFIED');
    expect(lines[4]).toContain('NONE');
    expect(lines.slice(1).every((line: string) => !/(^|,)WORKING(,|$)|(^|,)PASS(,|$)/.test(line))).toBe(true);
    expect(lines[0]).toContain('implementation');
    expect(lines[0]).toContain('verification');
    expect(lines[0]).toContain('test_id');
    expect(lines[0]).toContain('runtime_reached');
    // No row is marked verified by generation: every row stays untested with no last run.
    const header = csvLine(lines[0]);
    const verificationIndex = header.indexOf('verification');
    const lastRunIndex = header.indexOf('last_run');
    const runtimeIndex = header.indexOf('runtime_reached');
    expect(lines.slice(1).every((line: string) => csvLine(line)[verificationIndex] === 'untested')).toBe(true);
    expect(lines.slice(1).every((line: string) => csvLine(line)[lastRunIndex] === 'NEVER')).toBe(true);
    expect(lines.slice(1).every((line: string) => csvLine(line)[runtimeIndex] === 'UNVERIFIED')).toBe(true);
    expect(lines[4]).toContain('jsx');
  });

  it('writes metadata for actions, pack skills, agents, widgets and menus, and adopts test IDs', () => {
    const inventory = {
      routes: [{ route: 'Chat', file: 'src/screens/ChatScreen/index.tsx', mapping: 'resolved', implementation: 'implemented', runtimeReached: 'YES' }],
      tools: ['calculator'], toolHandlers: ['calculator'], skills: { builtin: ['summarize'], packs: { packs: [{ file: 'pack.json', count: 1 }], skills: [{ file: 'pack.json', name: 'pack-skill', hasBody: true }] } },
      ipc: { handlers: ['desktop:ping'] }, keyboardShortcuts: [{ combo: 'Ctrl+K', action: 'commandPalette' }],
      agents: [{ id: 'atlas', name: 'Atlas', kind: 'agent', file: 'src/stores/agentStore.ts' }],
      widgets: [{ id: 'calculator', name: 'Calculator', kind: 'host-widget', file: 'src/widgets/host/builtin/CalculatorWidget.tsx' }],
      menus: [{ menu: 'File', label: 'New Chat', action: 'newChat', file: 'desktop/lib/applicationMenu.cjs', platformRestrictions: 'Windows desktop only', entryPoint: 'Windows menu > File > New Chat' }],
      actions: [{ kind: 'jsx', route: 'Chat', label: 'Send', intent: 'Send', file: 'src/screens/ChatScreen/index.tsx', line: 10, prop: 'onPress', handler: '() => send()', testId: 'send-button' }],
    };
    const lines = inv.inventoryToCsv(inventory).trim().split('\n');
    const header = csvLine(lines[0]);
    const index = (name: string) => header.indexOf(name);
    const rows = lines.slice(1).map((line: string) => csvLine(line));
    const action = rows.find((row: string[]) => row[index('kind')] === 'action:jsx');
    expect(action[index('test_id')]).toBe('send-button');
    expect(action[index('implementation')]).toBe('implemented');
    expect(action[index('responsible_module')]).toBe('src/screens/ChatScreen');
    expect(action[index('entry_point')]).toContain('Send');
    const screen = rows.find((row: string[]) => row[index('kind')] === 'screen');
    expect(screen[index('runtime_reached')]).toBe('YES');
    const packSkill = rows.find((row: string[]) => row[index('kind')] === 'skill:pack');
    expect(packSkill[index('route_or_target')]).toBe('pack:pack.json#pack-skill');
    expect(rows.some((row: string[]) => row[index('kind')] === 'agent-default' && row[index('route_or_target')] === 'atlas')).toBe(true);
    expect(rows.some((row: string[]) => row[index('kind')] === 'widget' && row[index('route_or_target')] === 'calculator')).toBe(true);
    const menu = rows.find((row: string[]) => row[index('kind')] === 'menu');
    expect(menu[index('platform_restrictions')]).toBe('Windows desktop only');
    const tool = rows.find((row: string[]) => row[index('kind')] === 'tool');
    expect(tool[index('implementation')]).toBe('implemented');
  });

  it('compares a runtime trace against the route list and keeps unreached routes untested', () => {
    const root = path.resolve(__dirname, '..', '..', '..');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-trace-'));
    const traceFile = path.join(dir, 'trace.json');
    fs.writeFileSync(traceFile, JSON.stringify({ visited: ['Chat'] }));
    expect(inv.readRuntimeVisited(traceFile)).toEqual(['Chat']);
    const partial = inv.buildInventory(root, { runtimeVisited: inv.readRuntimeVisited(traceFile), runtimeSource: 'trace.json' });
    expect(partial.runtimeReach.compared).toBe(true);
    expect(partial.runtimeReach.visited).toEqual(['Chat']);
    expect(partial.routes.find((r: { route: string }) => r.route === 'Chat').runtimeReached).toBe('YES');
    expect(partial.routes.filter((r: { runtimeReached: string }) => r.runtimeReached === 'NO').length).toBe(partial.routes.length - 1);
    expect(partial.routes.find((r: { route: string }) => r.route === 'Chat').q1).toBe('UNVERIFIED');
    expect(partial.runtimeReach.notReached.length).toBe(partial.routes.length - 1);
    // A trace never turns an acceptance row into a pass.
    expect(inv.inventoryToCsv(partial).split('\n').slice(1, -1).every((line: string) => !/(^|,)PASS(,|$)/.test(line))).toBe(true);
    expect(() => inv.readRuntimeVisited(path.join(dir, 'missing.json'))).toThrow();
    fs.writeFileSync(traceFile, JSON.stringify({ nope: true }));
    expect(() => inv.readRuntimeVisited(traceFile)).toThrow(/Runtime trace/);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('checkInventory fails closed on missing manifest rows and undocumented tools', () => {
    const base = {
      gaps: { missingManifest: ['NewScreen'], unknownManifest: ['TabOnly'], duplicateRoutes: [], undocumentedTools: ['new_tool'], missingHandlers: [], extraHandlers: ['ghost'] },
    };
    const failed = inv.checkInventory(base);
    expect(failed.ok).toBe(false);
    expect(failed.errors.join(' ')).toMatch(/NewScreen/);
    expect(failed.errors.join(' ')).toMatch(/new_tool/);
    expect(failed.warnings.join(' ')).toMatch(/TabOnly/);
    const clean = inv.checkInventory({ gaps: { missingManifest: [], unknownManifest: [], duplicateRoutes: [], undocumentedTools: [], missingHandlers: [], extraHandlers: [] } });
    expect(clean).toEqual({ ok: true, errors: [], warnings: [] });
    const ledgerGaps = inv.checkInventory({ gaps: {
      missingManifest: [], unknownManifest: [], duplicateRoutes: [], undocumentedTools: [], missingHandlers: [], extraHandlers: [],
      missingRouteMappings: ['Ghost'], unresolvedRouteMappings: ['Maybe'], duplicateActionIds: ['jsx:a:1:2:onPress'],
      emptyCallbacks: ['jsx:a:2:1:onPress', 'jsx:a:3:1:onPress', 'jsx:a:4:1:onPress', 'jsx:a:5:1:onPress'], duplicateTestIds: ['src/a.tsx:save'], unreachableRoutes: ['Old'],
    } });
    expect(ledgerGaps.ok).toBe(false);
    expect(ledgerGaps.errors.join(' ')).toMatch(/Ghost/);
    expect(ledgerGaps.errors.join(' ')).toMatch(/Duplicate action IDs/);
    expect(ledgerGaps.warnings.join(' ')).toMatch(/unresolved screen mapping/);
    expect(ledgerGaps.warnings.join(' ')).toMatch(/empty or unresolved handlers: 4/);
    expect(ledgerGaps.warnings.join(' ')).toMatch(/Duplicate test IDs/);
    expect(ledgerGaps.warnings.join(' ')).toMatch(/not named outside the navigator/);
  });

  it('parses CLI options and rejects unknown options', () => {
    expect(inv.parseArgs(['--json', '--check', '--out', 'a.json', '--csv', 'a.csv'])).toMatchObject({ json: true, check: true, out: 'a.json', csv: 'a.csv' });
    expect(inv.parseArgs(['--runtime', 'trace.json'])).toMatchObject({ runtime: 'trace.json' });
    expect(() => inv.parseArgs(['--bogus'])).toThrow(/Unknown option/);
  });
});

/** Audit A14 / sections D-G: runtime inventory extraction and UNVERIFIED acceptance ledger. */
const inv = require('../../../scripts/audit/runtime-inventory.cjs');
const path = require('node:path');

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
  });

  it('parses CLI options and rejects unknown options', () => {
    expect(inv.parseArgs(['--json', '--check', '--out', 'a.json', '--csv', 'a.csv'])).toMatchObject({ json: true, check: true, out: 'a.json', csv: 'a.csv' });
    expect(() => inv.parseArgs(['--bogus'])).toThrow(/Unknown option/);
  });
});

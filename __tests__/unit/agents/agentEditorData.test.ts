import { buildSkillPicker, buildToolPicker, toolScopeLabel, unavailableReason } from '../../../src/agents/agentEditorData';
import type { ToolDefinition } from '../../../src/services/tools/types';

const tool = (id: string, over: Partial<ToolDefinition> = {}): ToolDefinition => ({
  id, name: id, displayName: `Tool ${id}`, description: `Does ${id}`, icon: 'tool', parameters: {}, ...over,
});
const tools: ToolDefinition[] = [
  tool('web_search'),
  tool('manage_document'),
  tool('run_shell', { windowsOnly: true }),
  tool('browse_open', { needsWebView: true }),
  tool('calendar_events', { deviceCalendar: true }),
  tool('read_file', { hidden: true }),
];

describe('agent editor pickers (AG09, AG10)', () => {
  it('lists offered tools with plain permission scopes from the same classifier as approvals', () => {
    expect(toolScopeLabel('web_search')).toBe('Uses the internet (no approval)');
    expect(toolScopeLabel('manage_document')).toBe('Changes saved data (asks first)');
    expect(toolScopeLabel('run_shell')).toBe('Runs code or commands (asks first)');
    expect(toolScopeLabel('calculator')).toBe('Reads only');
  });

  it('builds a searchable picker and lists unavailable tools with the reason', () => {
    const view = buildToolPicker(tools, '', (t) => !t.windowsOnly && !t.needsWebView && !t.deviceCalendar);
    expect(view.total).toBe(5); // hidden legacy tool is never listed
    expect(view.available.flatMap((g) => g.tools.map((t) => t.id)).sort()).toEqual(['manage_document', 'web_search']);
    expect(view.unavailable.map((t) => [t.id, t.reason])).toEqual(expect.arrayContaining([
      ['run_shell', 'Windows app only'],
      ['browse_open', 'Needs the in-app browser (not offered on the web build)'],
      ['calendar_events', 'Phone calendar only (not offered on the web or Windows build)'],
    ]));
    const search = buildToolPicker(tools, 'shell', () => false);
    expect(search.unavailable.map((t) => t.id)).toEqual(['run_shell']);
    expect(unavailableReason(tools[0], true)).toBeNull();
  });

  it('shows skills with prerequisites, version and honest test state, assigned first', () => {
    const installed = [{ name: 'z-skill', description: 'Zeta', body: 'b', userInvocable: true, needs: [], enabled: true, addedAt: Date.parse('2026-12-01T00:00:00Z') }];
    const library = [
      { name: 'socialcrawl', description: 'Needs an API', body: 'b', userInvocable: true, needs: ['curl', 'python'] },
      { name: 'summarize', description: 'Summarize text', body: 'b', userInvocable: true, needs: [] },
    ];
    const items = buildSkillPicker({ installed, library, assigned: ['summarize'], query: '' });
    expect(items.map((i) => i.name)).toEqual(['summarize', 'socialcrawl', 'z-skill']);
    expect(items[0]).toMatchObject({ assigned: true, version: 'Built-in', status: 'instructions-only', statusLabel: 'Instructions only', testState: 'Not tested on this device' });
    expect(items[1]).toMatchObject({ assigned: false, status: 'needs-programs', prerequisites: ['curl', 'python'], statusLabel: 'Needs programs: curl, python' });
    expect(items[2].version).toBe('Installed 2026-12-01');
    expect(buildSkillPicker({ installed, library, assigned: [], query: 'api' }).map((i) => i.name)).toEqual(['socialcrawl']);
    expect(buildSkillPicker({ installed, library, assigned: [], query: 'nothing-here' })).toEqual([]);
  });
});

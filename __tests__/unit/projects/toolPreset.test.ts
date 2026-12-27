import { TOOL_PRESETS, filterToolsByPreset, toolAllowedByPreset, toolPresetOf } from '../../../src/projects/toolPreset';

describe('toolPresetOf', () => {
  it('keeps valid presets and defaults to act with approval', () => {
    expect(toolPresetOf('read')).toBe('read');
    expect(toolPresetOf('draft')).toBe('draft');
    expect(toolPresetOf('act')).toBe('act');
    expect(toolPresetOf(undefined)).toBe('act');
    expect(toolPresetOf(null)).toBe('act');
    expect(toolPresetOf('send-everything')).toBe('act');
  });

  it('labels all three presets in plain words', () => {
    expect(TOOL_PRESETS.map((p) => p.id)).toEqual(['read', 'draft', 'act']);
    for (const p of TOOL_PRESETS) {
      expect(p.label.length).toBeGreaterThan(3);
      expect(p.description.length).toBeGreaterThan(20);
    }
  });
});

describe('toolAllowedByPreset', () => {
  const ids = [
    'read_file', 'web_search', 'read_url', 'my_location', 'manage_document', 'write_file', 'update_project_document',
    'sales_outreach', 'practice_clients', 'run_shell', 'run_code', 'open_in_vscode', 'browse_open', 'browse_click',
    'browse_autofill', 'screen_click', 'github_create_pull_request', 'github_read', 'some_unknown_mcp_tool',
  ];

  it('read allows lookups and reads only, never writes, sends or machine controls', () => {
    const allowed = ids.filter((id) => toolAllowedByPreset(id, 'read'));
    expect(allowed).toEqual(['read_file', 'web_search', 'read_url', 'my_location', 'github_read']);
  });

  it('draft allows local edits and records, but not sending, machine controls or unknown tools', () => {
    const allowed = ids.filter((id) => toolAllowedByPreset(id, 'draft'));
    expect(allowed).toEqual([
      'read_file', 'web_search', 'read_url', 'my_location', 'manage_document', 'write_file',
      'update_project_document', 'sales_outreach', 'practice_clients', 'github_read',
    ]);
    expect(toolAllowedByPreset('run_shell', 'draft')).toBe(false);
    expect(toolAllowedByPreset('screen_type', 'draft')).toBe(false);
    expect(toolAllowedByPreset('browse_click', 'draft')).toBe(false);
    expect(toolAllowedByPreset('github_create_pull_request', 'draft')).toBe(false);
    expect(toolAllowedByPreset('some_unknown_mcp_tool', 'draft')).toBe(false);
  });

  it('act allows everything, including machine controls and unknown server tools', () => {
    for (const id of ids) expect(toolAllowedByPreset(id, 'act')).toBe(true);
  });

  it('filterToolsByPreset keeps the order and returns the same list for act', () => {
    const list = ['web_search', 'run_shell', 'read_file', 'manage_document'];
    expect(filterToolsByPreset(list, 'act')).toBe(list);
    expect(filterToolsByPreset(list, 'read')).toEqual(['web_search', 'read_file']);
    expect(filterToolsByPreset(list, 'draft')).toEqual(['web_search', 'read_file', 'manage_document']);
  });
});

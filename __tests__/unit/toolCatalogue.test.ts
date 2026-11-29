/** Guards for the tool layer a 4B model has to live with: a small fixed prompt, unique and well-formed tools, and discovery that finds each family. */
import { GATEWAY_DEFINITIONS } from '../../src/aitools/definitions';
import { BUILTIN_TOOLS } from '../../src/aitools/builtin';
import { findTools } from '../../src/aitools/registry';

it('keeps the prompt cost fixed: four gateway tools, however many tools exist', () => {
  expect(GATEWAY_DEFINITIONS.map((d) => d.id)).toEqual(['find_tools', 'use_tool', 'run_code', 'create_tool']);
  expect(JSON.stringify(GATEWAY_DEFINITIONS).length).toBeLessThan(4500);
  expect(BUILTIN_TOOLS.length).toBeGreaterThan(40);
});

it('has unique, well-formed tools', () => {
  const names = BUILTIN_TOOLS.map((t) => t.name);
  expect(new Set(names).size).toBe(names.length);
  const types = new Set(['number', 'integer', 'string', 'boolean', 'array', 'object', 'any']);
  const walk = (s: any): void => { expect(types.has(s.type)).toBe(true); if (s.items) walk(s.items); for (const p of Object.values(s.properties ?? {})) walk(p); };
  for (const t of BUILTIN_TOOLS) {
    expect(t.name).toMatch(/^[a-z][a-z0-9_]{2,39}$/);
    expect(t.description.length).toBeGreaterThan(30);
    expect(t.description.length).toBeLessThan(700);
    expect((t.tags ?? []).length).toBeGreaterThan(1);
    expect(t.permissions.length).toBeGreaterThan(0);
    for (const s of Object.values(t.input)) walk(s);
  }
});

it('finds each family of tools from a plain request', () => {
  const first = (q: string): string[] => findTools(q).map((s) => s.name);
  expect(first('work out a mortgage payment')).toContain('loan_calculator');
  expect(first('make a budget spreadsheet')).toContain('office_create');
  expect(first('analyze this csv data and clean duplicates')).toEqual(expect.arrayContaining(['data_load']));
  expect(first('remember who works at which company')).toContain('graph_add');
  expect(first('build me a small app with a form')).toContain('app_create');
  expect(first('do deep research with sources and citations')).toContain('research_start');
  expect(first('get a second opinion from experts')).toContain('panel_convene');
  expect(first('write minutes and action items for the meeting')).toContain('meeting_minutes');
  expect(first('tidy up my downloads folder')).toContain('files_plan');
  expect(first('run a text adventure game with dice')).toContain('story_new');
  expect(first('check this receipt total')).toContain('visual_receipt');
  expect(first('run a powershell command')).not.toContain('pc_shell'); // only in the Windows app
});

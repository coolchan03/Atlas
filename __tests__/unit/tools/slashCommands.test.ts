/** Slash commands call a tool or a skill the same way; a small icon shows which one it is. */
import { calledSlashTool, slashSuggestions, slashToolNote, slashTools, toolSlashSuggestions } from '../../../src/services/tools/slashCommands';
import type { ToolDefinition } from '../../../src/services/tools/types';
import type { Skill } from '../../../src/skills/skillsStore';

const tool = (id: string, extra: Partial<ToolDefinition> = {}): ToolDefinition => ({
  id, name: id, displayName: id, description: '', icon: 'hash', parameters: {}, ...extra,
});
const skill = (name: string, extra: Partial<Skill> = {}): Skill => ({
  name, description: '', body: '', enabled: true, userInvocable: true, ...extra,
} as Skill);

it('finds the tool called at the start of the message, with underscores or dashes', () => {
  const tools = [tool('web_search'), tool('calculator')];
  expect(calledSlashTool('/web_search cheap flights', tools)?.id).toBe('web_search');
  expect(calledSlashTool('/web-search cheap flights', tools)?.id).toBe('web_search');
  expect(calledSlashTool('/unknown x', tools)).toBeUndefined();
  expect(calledSlashTool('search /web_search', tools)).toBeUndefined();
  expect(calledSlashTool('/web_search', tools)?.id).toBe('web_search');
});

it('lets a skill win when a slash name matches both a skill and a tool', () => {
  const tools = [tool('debug_code')];
  const skills = [skill('debug-code')];
  expect(calledSlashTool('/debug-code find the crash', tools, skills)).toBeUndefined();
  expect(calledSlashTool('/debug_code find the crash', tools, skills)?.id).toBe('debug_code');
  expect(calledSlashTool('/debug-code find the crash', tools)?.id).toBe('debug_code');
});

it('shows one chip for a name shared by a skill and a tool', () => {
  const items = slashSuggestions('/deb', [skill('debug-code')], { tools: [tool('debug_code', { displayName: 'Debug code' })] });
  expect(items.map((i) => `${i.kind}:${i.name}`)).toEqual(['skill:debug-code']);
});

it('suggests tools by prefix and ignores a trailing space', () => {
  const tools = [tool('calculator'), tool('calendar_events'), tool('web_search')];
  expect(toolSlashSuggestions('/cal', tools).map((t) => t.id)).toEqual(['calculator', 'calendar_events']);
  expect(toolSlashSuggestions('/', tools).map((t) => t.id)).toEqual(['calculator', 'calendar_events', 'web_search']);
  expect(toolSlashSuggestions('/cal now', tools)).toEqual([]);
  expect(toolSlashSuggestions('hello', tools)).toEqual([]);
});

it('offers skills and tools together, and marks each one with its own kind and icon', () => {
  const items = slashSuggestions('/cal', [skill('calc-notes', { description: 'Notes about sums' })], { tools: [tool('calculator', { displayName: 'Calculator' })] });
  expect(items).toEqual([
    { kind: 'skill', name: 'calc-notes', icon: 'zap', title: 'Notes about sums' },
    { kind: 'tool', name: 'calculator', icon: 'tool', title: 'Calculator' },
  ]);
});

it('tells the model to call the slash-called tool without asking again', () => {
  expect(slashToolNote(undefined)).toBe('');
  const note = slashToolNote(tool('web_search'));
  expect(note).toContain('called the tool "web_search" directly');
  expect(note).toContain('Call the "web_search" tool now');
  expect(note).toContain('Do not ask them to confirm');
});

it('lists only visible tools that this build can run', () => {
  const ids = slashTools().map((t) => t.id);
  expect(ids).toContain('calculator');
  expect(ids).not.toContain('run_shell'); // Windows only, and no desktop host here
  expect(ids).not.toContain('read_file'); // hidden legacy tool
});

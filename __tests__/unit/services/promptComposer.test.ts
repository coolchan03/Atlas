import {
  composeSystemPrompt, ensureSingleSystemMessage, finalizeModelRequest, FALLBACK_SYSTEM_PROMPT,
} from '../../../src/services/promptComposer';
import {
  buildPromptDiagnostics, describePromptDiagnostics, promptSections, usePromptDiagnostics,
} from '../../../src/services/promptDiagnostics';
import type { Message } from '../../../src/types';

const msg = (id: string, role: Message['role'], content: string, extra: Partial<Message> = {}): Message => ({
  id, role, content, timestamp: 1, ...extra,
});

describe('promptComposer', () => {
  it('builds one ordered system prompt and removes empty sections, repeated ids and repeated paragraphs', () => {
    const out = composeSystemPrompt([
      { id: 'role', label: 'Role', content: 'You are careful.' },
      { id: 'empty', label: 'Empty', content: '   ' },
      { id: 'role', label: 'Role again', content: 'Should not appear.' },
      { id: 'dupe', label: 'More', content: 'You are careful.\n\nAdd one useful detail.' },
    ]);
    expect(out).toBe('## Role\nYou are careful.\n\n## More\nAdd one useful detail.');
    expect(out.indexOf('## Role')).toBeLessThan(out.indexOf('## More'));
  });

  it('keeps content identical to an earlier section when keepDuplicate is set', () => {
    const out = composeSystemPrompt([
      { id: 'a', label: 'A', content: 'Repeat me.' },
      { id: 'b', label: 'B', content: 'Repeat me.', keepDuplicate: true },
    ]);
    expect(out.match(/Repeat me\./g)).toHaveLength(2);
  });

  it('merges several system messages into one, removes exact duplicates and keeps roles in order', () => {
    const input = [
      msg('u1', 'user', 'Before'),
      msg('s1', 'system', 'Rule A'),
      msg('a1', 'assistant', 'Answer'),
      msg('s2', 'system', 'Rule B'),
      msg('s3', 'system', 'Rule A'),
      msg('t1', 'tool', 'Tool output'),
      msg('u2', 'user', 'After'),
    ];
    const result = ensureSingleSystemMessage(input);
    expect(result.mergedSystems).toBe(3);
    expect(result.messages.filter((m) => m.role === 'system')).toHaveLength(1);
    expect(result.messages.find((m) => m.role === 'system')?.content).toBe('Rule A\n\nRule B');
    expect(result.messages.map((m) => m.role)).toEqual(['user', 'system', 'assistant', 'tool', 'user']);
    expect(result.messages.map((m) => m.content)).toEqual(['Before', 'Rule A\n\nRule B', 'Answer', 'Tool output', 'After']);
  });

  it('adds a neutral fallback only when no system text exists', () => {
    const result = ensureSingleSystemMessage([msg('u', 'user', 'Hello')]);
    const systems = result.messages.filter((m) => m.role === 'system');
    expect(systems).toHaveLength(1);
    expect(systems[0].content).toBe(FALLBACK_SYSTEM_PROMPT);
    expect(result.messages[0].role).toBe('system');
    expect(result.messages[1].content).toBe('Hello');
  });

  it('keeps system-info notices out of the model system role', () => {
    const result = ensureSingleSystemMessage([
      msg('s', 'system', 'Rule'),
      msg('info', 'system', 'Saved model note', { isSystemInfo: true }),
    ]);
    expect(result.messages.filter((m) => m.role === 'system' && !m.isSystemInfo)).toHaveLength(1);
    expect(result.messages.find((m) => m.isSystemInfo)?.content).toBe('Saved model note');
  });

  it('finalizes for every provider path and records only sizes, not prompt text', () => {
    usePromptDiagnostics.getState().clear();
    const secret = 'private-token-XYZZY';
    for (const provider of ['remote', 'local', 'litert', 'litert-active', 'helper']) {
      const out = finalizeModelRequest([
        msg('s1', 'system', `Rule one ${secret}`),
        msg('s2', 'system', 'Rule two'),
        msg('u', 'user', 'User message'),
      ], { provider, tools: 2, latencyMs: 12 });
      expect(out.messages.filter((m) => m.role === 'system')).toHaveLength(1);
      expect(out.diagnostics?.systemMessages).toBe(1);
      expect(out.diagnostics?.provider).toBe(provider);
      expect(out.diagnostics?.toolCount).toBe(2);
      expect(out.diagnostics?.latencyMs).toBe(12);
      expect(JSON.stringify(out.diagnostics)).not.toContain(secret);
      expect(JSON.stringify(usePromptDiagnostics.getState().history)).not.toContain(secret);
    }
  });

  it('parses section sizes and gives a short description without content', () => {
    const d = buildPromptDiagnostics({
      provider: 'local', profile: 'Balanced', mergedSystems: 2,
      messages: [msg('s', 'system', '## Role\nHello there.\n\n## Skills\nUse a skill.'), msg('u', 'user', 'Hi')],
      tools: [{ name: 'a' }],
    });
    expect(promptSections(d.sections.map((s) => `## ${s.label}\nx`).join('\n'))).toHaveLength(2);
    expect(d.sections.map((s) => s.label)).toEqual(['Role', 'Skills']);
    expect(d.totalChars).toBeGreaterThan(0);
    expect(d.toolCount).toBe(1);
    expect(d.toolSchemaChars).toBeGreaterThan(0);
    const line = describePromptDiagnostics(d);
    expect(line).toContain('1 system message');
    expect(line).toContain('1 tool');
    expect(line).not.toContain('Hello there');
    expect(describePromptDiagnostics(null)).toMatch(/No model request/);
  });
});

import { checkScopedCall, isApprovedPath, scopeForMember, toolReceiptKey } from '../../../src/teams/scope';
import type { TeamMember } from '../../../src/teams/types';

const member = (over: Partial<TeamMember> = {}): TeamMember => ({
  id: 'm1', name: 'Worker', rolePrompt: 'work', tools: [], ...over,
});

describe('AG18 member scope', () => {
  it('keeps network tools off unless the member scope allows network', () => {
    const plain = scopeForMember(member({ tools: ['read_file', 'web_search', 'manage_document'] }));
    expect(plain.tools).toEqual(['read_file', 'manage_document']);
    expect(plain.network).toBe(false);
    expect(plain.refused).toEqual([{ tool: 'web_search', reason: expect.stringMatching(/Network access is not approved/) }]);

    const online = scopeForMember(member({ tools: ['read_file', 'web_search'], scope: { network: true } }));
    expect(online.tools).toEqual(['read_file', 'web_search']);
  });

  it('turns every tool off for a protected project and applies the member budget', () => {
    const blocked = scopeForMember(member({ tools: ['read_file'], scope: { files: ['src/a.ts'], budget: { maxSteps: 3, maxSeconds: 20 } } }), { blockAll: true });
    expect(blocked.tools).toEqual([]);
    expect(blocked.files).toEqual(['src/a.ts']);
    expect(blocked.budget).toEqual({ maxSteps: 3, maxSeconds: 20 });
    expect(blocked.refused[0].reason).toMatch(/protected/);
    const fallback = scopeForMember(member({ tools: ['read_file'] }));
    expect(fallback.budget).toEqual({ maxSteps: 12, maxSeconds: 300 });
    expect(fallback.files).toBeUndefined();
  });

  it('refuses files outside the approved files and tools outside the member list', () => {
    const scoped = scopeForMember(member({ tools: ['read_file', 'manage_document'], scope: { files: ['src/team/'] } }));
    expect(isApprovedPath('src/team/a.ts', ['src/team'])).toBe(true);
    expect(isApprovedPath('src/other/a.ts', ['src/team'])).toBe(false);
    expect(isApprovedPath('./src/a.ts', ['src/a.ts'])).toBe(true);
    expect(checkScopedCall(member(), scoped, { name: 'read_file', arguments: { path: 'src/team/a.ts' } }).ok).toBe(true);
    const outside = checkScopedCall(member(), scoped, { name: 'manage_document', arguments: { action: 'save', path: 'src/other/a.ts', content: 'x' } });
    expect(outside.ok).toBe(false);
    expect(outside.reason).toMatch(/not an approved file/);
    const unlisted = checkScopedCall(member(), scoped, { name: 'run_shell', arguments: {} });
    expect(unlisted.ok).toBe(false);
    expect(unlisted.reason).toMatch(/not one of this member's tools/);
    const online = scopeForMember(member({ tools: ['web_search'] }));
    expect(checkScopedCall(member({ tools: ['web_search'] }), online, { name: 'web_search', arguments: { query: 'x' } }).ok).toBe(false);
  });

  it('limits search_code to approved files with path_filter', () => {
    const scoped = scopeForMember(member({ tools: ['search_code'], scope: { files: ['src/team/'] } }));
    expect(checkScopedCall(member(), scoped, { name: 'search_code', arguments: { query: 'secret' } }).ok).toBe(false);
    expect(checkScopedCall(member(), scoped, { name: 'search_code', arguments: { query: 'secret', path_filter: 'src/other/' } }).ok).toBe(false);
    expect(checkScopedCall(member(), scoped, { name: 'search_code', arguments: { query: 'secret', path_filter: 'src/team/' } }).ok).toBe(true);
  });

  it('builds a stable receipt key for a tool call', () => {
    const a = toolReceiptKey('m1:turn', 1, { name: 'read_file', args: { path: 'a.md' } });
    const b = toolReceiptKey('m1:turn', 1, { name: 'read_file', args: { path: 'a.md' } });
    const c = toolReceiptKey('m1:turn', 1, { name: 'read_file', args: { path: 'b.md' } });
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a.startsWith('m1:turn:1:read_file:')).toBe(true);
  });
});

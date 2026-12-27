/**
 * A project's tool preset narrows the tools its chats offer: read only keeps lookups and reads, draft only adds local
 * edits and records, and act with approval leaves the list unchanged. The approval gate is not changed here.
 */
import { useAppStore } from '../../../src/stores/appStore';
import { useChatStore } from '../../../src/stores/chatStore';
import { useProjectStore } from '../../../src/stores/projectStore';
import { projectToolPreset, toolsForConversation } from '../../../src/services/tools/chatTools';
import type { ToolPreset } from '../../../src/projects/toolPreset';

const TOOLS = [
  'list_files', 'web_search', 'manage_document', 'update_project_document', 'sales_outreach', 'practice_clients',
  'run_shell', 'run_code', 'browse_click', 'open_in_vscode',
];

const project = (id: string, kind: string, toolPreset?: ToolPreset) => ({
  id, name: id, description: '', systemPrompt: '', kind, toolPreset, createdAt: '', updatedAt: '',
});

const conv = (projectId: string, extra: Record<string, unknown> = {}) => ({
  id: `c-${projectId}`, projectId, enabledTools: TOOLS, messages: [], ...extra,
});

beforeEach(() => {
  useAppStore.getState().updateSettings({ safeMode: false, enabledTools: [] });
  useProjectStore.setState({ projects: [
    project('read-biz', 'business', 'read'),
    project('draft-biz', 'business', 'draft'),
    project('act-biz', 'business', 'act'),
    project('old-biz', 'business'),
  ] as never });
  useChatStore.setState({ conversations: [] as never });
});

describe('project tool preset in toolsForConversation', () => {
  it('reads the stored preset and defaults old projects to act', () => {
    expect(projectToolPreset('read-biz')).toBe('read');
    expect(projectToolPreset('draft-biz')).toBe('draft');
    expect(projectToolPreset('old-biz')).toBe('act');
    expect(projectToolPreset(undefined)).toBe('act');
  });

  it('read only keeps reads and web lookups, and drops writes, sends and machine controls', () => {
    expect(toolsForConversation(conv('read-biz') as never)).toEqual(['list_files', 'web_search']);
  });

  it('draft only keeps local edits and records, and drops commands, browser presses and desktop controls', () => {
    expect(toolsForConversation(conv('draft-biz') as never)).toEqual([
      'list_files', 'web_search', 'manage_document', 'update_project_document', 'sales_outreach', 'practice_clients',
    ]);
  });

  it('act with approval and old projects keep the full list unchanged', () => {
    // The Coder-only rule still applies to ordinary chats: run_shell and run_code are dropped before any preset.
    // This test build is not the Windows app, so its desktop-only tool (open_in_vscode) is dropped too.
    const base = TOOLS.filter((t) => t !== 'run_shell' && t !== 'run_code' && t !== 'open_in_vscode');
    expect(toolsForConversation(conv('act-biz') as never)).toEqual(base);
    expect(toolsForConversation(conv('old-biz') as never)).toEqual(base);
    const g = globalThis as { atlasHost?: unknown };
    const previousHost = g.atlasHost;
    g.atlasHost = { platform: 'win32', ext: async () => ({}), shell: { run: async () => ({}) }, db: { query: async () => ({}) } };
    try {
      expect(toolsForConversation(conv('act-biz') as never)).toContain('open_in_vscode');
    } finally {
      if (previousHost === undefined) delete g.atlasHost; else g.atlasHost = previousHost;
    }
  });

  it('filters agent-mode additions and leaves private chats alone', () => {
    const read = toolsForConversation(conv('read-biz', { agentMode: true }) as never);
    expect(read).toEqual(expect.arrayContaining(['list_files', 'web_search', 'read_url']));
    expect(read).not.toContain('run_shell');
    expect(read).not.toContain('screen_look');
    expect(read).not.toContain('browse_click');
    expect(read).not.toContain('open_in_vscode');
    const act = toolsForConversation(conv('act-biz', { agentMode: true }) as never);
    expect(act).toContain('browse_click');
    expect(act).toContain('share_text');
    expect(act).not.toContain('screen_look');
    const privateChat = toolsForConversation({ id: 'p', projectId: 'read-biz', isPrivate: true, enabledTools: TOOLS } as never);
    const noProject = toolsForConversation({ id: 'n', enabledTools: TOOLS } as never);
    expect(privateChat).toEqual(noProject);
    expect(privateChat).toContain('browse_click');
  });
});

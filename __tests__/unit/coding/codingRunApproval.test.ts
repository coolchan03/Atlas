import { isCodingChatId, runGrantCoversTool, codingRunCoversCall } from '../../../src/coding/codingRunApproval';
import { useToolApprovals } from '../../../src/services/tools/toolApprovals';
import { useChatStore } from '../../../src/stores/chatStore';
import { useProjectStore } from '../../../src/stores/projectStore';
import { CODER_PROMPT } from '../../../src/coding/coderPrompt';

beforeEach(() => {
  useToolApprovals.setState({ allowedByChat: {}, alwaysAllowed: [], runGranted: {} });
  useProjectStore.setState({ projects: [
    { id: 'p-code', name: 'App', description: '', systemPrompt: '', kind: 'coding', createdAt: '', updatedAt: '' },
    { id: 'p-biz', name: 'Business', description: '', systemPrompt: '', kind: 'business', createdAt: '', updatedAt: '' },
  ] as never });
  useChatStore.setState({ conversations: [
    { id: 'c-coding', agentId: 'coder', kind: 'coding', projectId: 'p-code', messages: [] },
    { id: 'c-plain', agentId: null, projectId: 'p-biz', messages: [] },
    { id: 'c-private', agentId: 'coder', kind: 'coding', projectId: 'p-code', isPrivate: true, messages: [] },
  ] as never });
});

describe('coding run approval', () => {
  it('covers built-in coding tools and local edits, but not sends or MCP tools', () => {
    for (const tool of ['write_file', 'manage_document', 'coding_task', 'run_shell', 'run_checks', 'create_web_page', 'web_search', 'read_file']) {
      expect(runGrantCoversTool(tool)).toBe(true);
    }
    for (const tool of [
      'browse_click', 'browse_type', 'browse_autofill', 'github_create_pull_request', 'github_merge_pr', 'github_write',
      'github_upload', 'github_publish', 'github_open_pr', 'github_run_workflow', 'screen_click', 'screen_type', 'screen_key', 'mcp__home__list_notes',
    ]) {
      expect(runGrantCoversTool(tool)).toBe(false);
    }
  });

  it('recognises coding chats, and leaves normal and private chats alone', () => {
    expect(isCodingChatId('c-coding')).toBe(true);
    expect(isCodingChatId('c-plain')).toBe(false);
    expect(isCodingChatId('c-private')).toBe(false);
    expect(isCodingChatId('missing')).toBe(false);
    expect(isCodingChatId(undefined)).toBe(false);
  });

  it('only covers calls after the chat was granted a run', () => {
    expect(codingRunCoversCall('c-coding', 'write_file')).toBe(false);
    useToolApprovals.getState().grantRun('c-coding');
    expect(codingRunCoversCall('c-coding', 'write_file')).toBe(true);
    expect(codingRunCoversCall('c-coding', 'run_shell')).toBe(true);
    expect(codingRunCoversCall('c-coding', 'browse_click')).toBe(false);
    expect(codingRunCoversCall('c-coding', 'mcp__home__list_notes')).toBe(false);
    expect(codingRunCoversCall('c-plain', 'write_file')).toBe(false);
    useToolApprovals.getState().revokeRun('c-coding');
    expect(codingRunCoversCall('c-coding', 'write_file')).toBe(false);
  });

  it('clears run approvals with the kill switch and forgets them with the chat', () => {
    useToolApprovals.getState().grantRun('c-coding');
    useToolApprovals.getState().forgetChat('c-coding');
    expect(codingRunCoversCall('c-coding', 'write_file')).toBe(false);
    useToolApprovals.getState().grantRun('c-coding');
    useToolApprovals.getState().clearAll();
    expect(useToolApprovals.getState().runGranted).toEqual({});
  });
});

describe('Coder autonomy prompt', () => {
  it('tells the Coder to plan and build without asking for every detail', () => {
    expect(CODER_PROMPT).toMatch(/that is the whole order/);
    expect(CODER_PROMPT).toMatch(/Do not ask the person to confirm the plan/);
    expect(CODER_PROMPT).toMatch(/Ask a question only when a missing fact truly blocks all work/);
    expect(CODER_PROMPT).toMatch(/Allow all in this chat|coding tools for this chat/);
    expect(CODER_PROMPT).not.toMatch(/If the request is unclear, ask one short question/);
  });

});

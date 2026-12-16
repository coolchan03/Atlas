import { runGatedTool } from '../../../src/services/tools/toolGate';
import { persistentToolAuditEntries, useToolAudit } from '../../../src/services/tools/toolAudit';
import { persistentToolApprovals, useToolApprovals } from '../../../src/services/tools/toolApprovals';
import { useChatStore } from '../../../src/stores/chatStore';
import type { ToolCall, ToolResult } from '../../../src/services/tools/types';

const call: ToolCall = { id: 'read-doc', name: 'read_attached_document', arguments: { attachment_id: 'doc-a' } };
const result = (): ToolResult => ({ toolCallId: 'read-doc', name: call.name, content: 'read', durationMs: 1 });

describe('private chat tool audit', () => {
  beforeEach(() => {
    useToolAudit.getState().clear();
    useChatStore.setState({ conversations: [] } as any);
  });

  it('keeps private tool events in session memory and removes them when the chat is deleted', async () => {
    useChatStore.setState({ conversations: [{ id: 'private-chat', isPrivate: true, messages: [] }] } as any);
    await runGatedTool(call, 'private-chat', async () => result());

    const entry = useToolAudit.getState().entries.find((item) => item.chatId === 'private-chat');
    expect(entry?.ephemeral).toBe(true);
    expect(persistentToolAuditEntries(useToolAudit.getState().entries)).not.toContain(entry);
    useToolApprovals.getState().allowForChat('private-chat', 'write_file');
    useChatStore.getState().deleteConversation('private-chat');
    expect(useToolAudit.getState().entries.some((item) => item.chatId === 'private-chat')).toBe(false);
    expect(useToolApprovals.getState().allowedByChat['private-chat']).toBeUndefined();
  });

  it('retains audit records for ordinary chats', async () => {
    useChatStore.setState({ conversations: [{ id: 'saved-chat', isPrivate: false, messages: [] }] } as any);
    await runGatedTool(call, 'saved-chat', async () => result());

    const entry = useToolAudit.getState().entries.find((item) => item.chatId === 'saved-chat');
    expect(entry?.ephemeral).toBe(false);
    expect(persistentToolAuditEntries([entry!])).toEqual([entry]);
  });

  it('treats an unknown chat scope as session-only', async () => {
    await runGatedTool(call, 'missing-chat', async () => result());
    expect(useToolAudit.getState().entries[0]?.ephemeral).toBe(true);
    expect(persistentToolAuditEntries(useToolAudit.getState().entries)).not.toContain(useToolAudit.getState().entries[0]);
  });

  it('does not persist approvals for private, protected, or unknown chats', () => {
    useChatStore.setState({ conversations: [
      { id: 'private-chat', isPrivate: true, messages: [] },
      { id: 'protected-chat', pinVerifier: 'pin', messages: [] },
      { id: 'saved-chat', messages: [] },
    ] } as any);
    expect(persistentToolApprovals({ 'private-chat': ['write_file'], 'protected-chat': ['browse_click'], 'saved-chat': ['write_file'], 'missing-chat': ['delete_file'] }))
      .toEqual({ 'saved-chat': ['write_file'] });
  });
});

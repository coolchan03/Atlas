import { runGatedTool } from '../../../src/services/tools/toolGate';
import { persistentToolAuditEntries, useToolAudit } from '../../../src/services/tools/toolAudit';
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
    useToolAudit.getState().forgetChat('private-chat');
    expect(useToolAudit.getState().entries.some((item) => item.chatId === 'private-chat')).toBe(false);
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
  });
});

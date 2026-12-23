/**
 * Trajectory export integration: real chat store conversations flow through export, a batch, JSONL, and a file on disk.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { useChatStore } from '../../../src/stores/chatStore';
import { resetStores, flushPromises } from '../../utils/testHelpers';
import { writeTrajectoryExport, buildBatchExport, trajectoryToJsonl } from '../../../src/services/trajectoryExport';

describe('trajectory export from the chat store', () => {
  beforeEach(() => {
    resetStores();
  });

  it('exports a live conversation with tool turns to JSONL and a batch file', async () => {
    const store = useChatStore.getState();
    const first = store.createConversation('model-a', 'Tax questions');
    const add = useChatStore.getState().addMessage;
    add(first, { role: 'user', content: 'Can I deduct this laptop?' });
    add(first, {
      role: 'assistant', content: 'Let me check.',
      toolCalls: [{ id: 'call-1', name: 'search_knowledge_base', arguments: '{"query":"laptop deduction"}' }],
    });
    add(first, { role: 'tool', content: 'A laptop used only for work may be deducted.', toolName: 'search_knowledge_base', toolCallId: 'call-1' });
    add(first, { role: 'assistant', content: 'Check with your tax adviser; a work-only laptop may be deductible.' });
    // A blank chat is pruned when the next chat is created, so add the second after the first has messages.
    const second = useChatStore.getState().createConversation('model-b', 'Receipts');
    add(second, { role: 'user', content: 'Where is invoice 12?' });

    const conversations = useChatStore.getState().conversations;
    expect(conversations).toHaveLength(2);
    const batch = buildBatchExport(conversations, { exportedAt: '2026-12-23T00:00:00.000Z' });
    expect(batch.summary.chats).toBe(2);
    expect(batch.summary.messages).toBe(5);
    expect(batch.summary.toolCalls).toBe(1);
    expect(batch.summary.tools).toEqual([{ name: 'search_knowledge_base', calls: 1 }]);

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-export-'));
    const out = path.join(dir, 'batch.jsonl');
    const written = await writeTrajectoryExport(conversations, {
      format: 'jsonl', exportedAt: '2026-12-23T00:00:00.000Z', path: out,
      write: async (target, content) => fs.writeFileSync(target, content, 'utf8'),
    });
    expect(written.chats).toBe(2);
    const lines = fs.readFileSync(out, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
    expect(lines[0].type).toBe('batch');
    expect(lines.filter((line) => line.type === 'message')).toHaveLength(5);
    const assistant = lines.find((line) => line.toolCalls);
    expect(assistant.toolCalls[0].name).toBe('search_knowledge_base');
    const tool = lines.find((line) => line.role === 'tool');
    expect(tool.toolCallId).toBe('call-1');
    expect(tool.content).toContain('deducted');

    const taxChat = conversations.find((chat) => chat.id === first);
    expect(taxChat).toBeDefined();
    const single = trajectoryToJsonl(buildBatchExport([taxChat!], { exportedAt: '2026-12-23T00:00:00.000Z' }).chats[0]);
    expect(single.split('\n').filter(Boolean)).toHaveLength(5);
    await flushPromises();
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

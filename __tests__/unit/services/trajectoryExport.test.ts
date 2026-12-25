/**
 * Trajectory export unit tests: message mapping, summary, JSON and JSONL output, batch export and file writing.
 */
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import type { Conversation, Message } from '../../../src/types';
import {
  TRAJECTORY_FORMAT, BATCH_FORMAT, exportMessage, summarizeMessages, buildTrajectory, trajectoryToJson, trajectoryToJsonl,
  buildBatchExport, batchToJsonl, safeExportName, serializeTrajectoryExport, writeTrajectoryExport,
} from '../../../src/services/trajectoryExport';
import * as deviceTools from '../../../src/atlasTools/deviceTools';

jest.mock('../../../src/atlasTools/deviceTools', () => ({ writeFile: jest.fn() }));

function message(partial: Partial<Message> & { role: Message['role']; content: string }): Message {
  return { id: `m-${Math.random().toString(36).slice(2, 8)}`, timestamp: 1700000000000, ...partial };
}

const toolMessages: Message[] = [
  message({ role: 'system', content: 'You are Shelly.', isStreaming: true }),
  message({ role: 'user', content: 'Read the invoice and add it up.', timestamp: 1700000001000, attachments: [{
    id: 'att-1', type: 'document', uri: 'file:///invoice.pdf', fileName: 'invoice.pdf', mimeType: 'application/pdf', fileSize: 1200, textContent: 'very long hidden text',
  }] }),
  message({
    role: 'assistant', content: 'I will check the file.', reasoningContent: 'The user wants a sum.',
    toolCalls: [{ id: 'call-1', name: 'read_file', arguments: '{"path":"invoice.pdf"}' }, { id: 'call-2', name: 'calculator', arguments: '{"expression":"1+1"}' }],
    generationTimeMs: 450,
  }),
  message({ role: 'tool', content: 'Total: 2', toolName: 'calculator', toolCallId: 'call-2' }),
  message({ role: 'assistant', content: 'The total is 2.', audioPath: '/tmp/reply.wav', isThinking: false }),
];

function makeConversation(overrides: Partial<Conversation> = {}): Conversation {
  return {
    id: 'conv-export-1', title: 'Invoice check', modelId: 'model-x', messages: toolMessages,
    createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:05:00.000Z', projectId: 'proj-1', agentId: 'accountant', kind: 'chat',
    ...overrides,
  };
}

describe('exportMessage', () => {
  it('keeps content, reasoning, tool data and attachment references without live or heavy fields', () => {
    const exported = exportMessage(toolMessages[1], 1);
    expect(exported).toMatchObject({ index: 1, role: 'user', content: 'Read the invoice and add it up.', timestamp: 1700000001000 });
    expect(exported.attachments).toEqual([{
      id: 'att-1', type: 'document', uri: 'file:///invoice.pdf', fileName: 'invoice.pdf', mimeType: 'application/pdf', fileSize: 1200,
    }]);
    expect(JSON.stringify(exported)).not.toContain('very long hidden text');

    const assistant = exportMessage(toolMessages[2], 2);
    expect(assistant.reasoning).toBe('The user wants a sum.');
    expect(assistant.toolCalls).toEqual([
      { id: 'call-1', name: 'read_file', arguments: '{"path":"invoice.pdf"}' },
      { id: 'call-2', name: 'calculator', arguments: '{"expression":"1+1"}' },
    ]);
    expect(assistant.generationTimeMs).toBe(450);
    expect(assistant).not.toHaveProperty('isStreaming');

    const system = exportMessage({ ...toolMessages[0], isSystemInfo: true }, 0);
    expect(system.isSystemInfo).toBe(true);
    expect(system).not.toHaveProperty('isStreaming');
    const audio = exportMessage(toolMessages[4], 4);
    expect(audio.audioPath).toBe('/tmp/reply.wav');
  });

  it('does not fail when arguments are not a string', () => {
    const odd = message({ role: 'assistant', content: '', toolCalls: [{ name: 'calculator', arguments: 7 as unknown as string }] });
    expect(exportMessage(odd, 0).toolCalls).toEqual([{ name: 'calculator', arguments: '7' }]);
  });
});

describe('summary, JSON and JSONL', () => {
  it('counts messages, tool calls and tools in order of use', () => {
    const messages = toolMessages.map(exportMessage);
    expect(summarizeMessages(messages)).toEqual({
      messages: 5, userMessages: 1, assistantMessages: 2, toolCalls: 2, toolResults: 1,
      tools: [{ name: 'calculator', calls: 1 }, { name: 'read_file', calls: 1 }], attachments: 1, characters: expect.any(Number),
    });
  });

  it('builds a JSON trajectory with chat details and a version', () => {
    const trajectory = buildTrajectory(makeConversation(), { exportedAt: '2026-12-23T00:00:00.000Z' });
    expect(trajectory).toMatchObject({
      format: TRAJECTORY_FORMAT, version: 1, exportedAt: '2026-12-23T00:00:00.000Z',
      chat: { id: 'conv-export-1', title: 'Invoice check', modelId: 'model-x', projectId: 'proj-1', agentId: 'accountant', kind: 'chat' },
    });
    const parsed = JSON.parse(trajectoryToJson(trajectory));
    expect(parsed.messages).toHaveLength(5);
    expect(parsed.summary.toolCalls).toBe(2);
    expect(JSON.stringify(parsed)).not.toContain('very long hidden text');
  });

  it('omits project and agent fields when the chat has none', () => {
    const chat = makeConversation({ projectId: undefined, agentId: null, kind: undefined });
    const trajectory = buildTrajectory(chat, { exportedAt: '2026-12-23T00:00:00.000Z' });
    expect(trajectory.chat).not.toHaveProperty('projectId');
    expect(trajectory.chat).not.toHaveProperty('kind');
  });

  it('writes one header line and one line per message in JSONL', () => {
    const trajectory = buildTrajectory(makeConversation(), { exportedAt: '2026-12-23T00:00:00.000Z' });
    const lines = trajectoryToJsonl(trajectory).trim().split('\n').map((line) => JSON.parse(line));
    expect(lines).toHaveLength(6);
    expect(lines[0]).toMatchObject({ type: 'trajectory', format: TRAJECTORY_FORMAT, chat: { id: 'conv-export-1' } });
    expect(lines[1]).toMatchObject({ type: 'message', chatId: 'conv-export-1', role: 'system', index: 0 });
    expect(lines[3].toolCalls).toHaveLength(2);
  });
});

describe('batch export', () => {
  const chats = [
    makeConversation(),
    makeConversation({
      id: 'conv-export-2', title: 'Second chat',
      messages: [message({ role: 'user', content: 'Hi' }), message({ role: 'assistant', content: 'Hello', toolCalls: [{ name: 'calculator', arguments: '{}' }] })],
    }),
  ];

  it('combines chats with a shared tool summary', () => {
    const batch = buildBatchExport(chats, { exportedAt: '2026-12-23T00:00:00.000Z' });
    expect(batch.format).toBe(BATCH_FORMAT);
    expect(batch.summary).toEqual({
      chats: 2, messages: 7, toolCalls: 3,
      tools: [{ name: 'calculator', calls: 2 }, { name: 'read_file', calls: 1 }],
    });
    expect(batch.chats[1].chat.id).toBe('conv-export-2');
  });

  it('writes a batch header, then each chat header and its messages', () => {
    const batch = buildBatchExport(chats, { exportedAt: '2026-12-23T00:00:00.000Z' });
    const records = batchToJsonl(batch).trim().split('\n').map((line) => JSON.parse(line));
    expect(records[0]).toMatchObject({ type: 'batch', summary: { chats: 2, toolCalls: 3 } });
    expect(records.filter((r) => r.type === 'trajectory')).toHaveLength(2);
    expect(records.filter((r) => r.type === 'message')).toHaveLength(7);
  });
});

describe('serializeTrajectoryExport and writeTrajectoryExport', () => {
  it('names files safely and picks the right extension and type', () => {
    expect(safeExportName('Invoice check: 2026 / Q1!', 'chat')).toBe('invoice-check-2026-q1');
    expect(safeExportName('', 'chat')).toBe('chat');
    const chat = makeConversation();
    const json = serializeTrajectoryExport(chat, { exportedAt: '2026-12-23T10:11:12.000Z', format: 'json' });
    expect(json.filename).toBe('atlas-chat-invoice-check-2026-12-23T10-11-12.json');
    expect(json.mimeType).toBe('application/json');
    expect(json.chats).toBe(1);
    expect(JSON.parse(json.content).chat.id).toBe('conv-export-1');
    const jsonl = serializeTrajectoryExport([chat, makeConversation({ id: 'conv-2', title: 'Other' })], { exportedAt: '2026-12-23T10:11:12.000Z', format: 'jsonl', name: 'all' });
    expect(jsonl.filename).toBe('atlas-chats-all-2026-12-23T10-11-12.jsonl');
    expect(jsonl.mimeType).toBe('application/x-ndjson');
    expect(jsonl.chats).toBe(2);
    const rows = jsonl.content.trim().split('\n').map((line) => JSON.parse(line));
    expect(rows[0].type).toBe('batch');
  });

  it('uses a two-chat batch name for a list, even with one item', () => {
    const single = serializeTrajectoryExport([makeConversation()], { exportedAt: '2026-12-23T10:11:12.000Z' });
    expect(single.filename).toContain('atlas-chat-invoice-check');
    const none = serializeTrajectoryExport([], { exportedAt: 'not a date', format: 'jsonl' });
    expect(none.filename).toBe('atlas-chats-0-export.jsonl');
    expect(none.chats).toBe(0);
  });

  it('writes through an injected writer and reports where the file went', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-trajectory-'));
    const writer = jest.fn(async (filePath: string, content: string) => {
      fs.writeFileSync(filePath, content, 'utf8');
      return 'ok';
    });
    const target = path.join(dir, 'export.json');
    const result = await writeTrajectoryExport(makeConversation(), {
      format: 'json', exportedAt: '2026-12-23T10:11:12.000Z', path: target, write: writer,
    });
    expect(result.path).toBe(target);
    expect(result.filename).toBe('atlas-chat-invoice-check-2026-12-23T10-11-12.json');
    expect(writer).toHaveBeenCalledWith(target, result.content);
    expect(JSON.parse(fs.readFileSync(target, 'utf8')).chat.title).toBe('Invoice check');
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('uses the device file tool by default and turns a refusal into an error', async () => {
    const writeFile = deviceTools.writeFile as jest.Mock;
    writeFile.mockResolvedValueOnce('Saved trajectories/file.json (10 characters).');
    const result = await writeTrajectoryExport(makeConversation(), { exportedAt: '2026-12-23T10:11:12.000Z' });
    expect(result.path).toContain('trajectories/atlas-chat-invoice-check');
    expect(writeFile).toHaveBeenCalledWith(result.path, result.content);
    writeFile.mockResolvedValueOnce('The person declined to write this file.');
    await expect(writeTrajectoryExport(makeConversation(), { exportedAt: '2026-12-23T10:11:12.000Z' })).rejects.toThrow('declined');
  });
});

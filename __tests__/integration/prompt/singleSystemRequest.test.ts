/**
 * Final boundary check: each provider path sends exactly one system message, with no duplicated guidance.
 * Remote path uses the real OpenAICompatibleProvider.generate() and inspect the real request body.
 * Local/llama and LiteRT paths use the same finalizer and message formatters.
 */
import { OpenAICompatibleProvider } from '../../../src/services/providers/openAICompatibleProvider';
import { buildOpenAIMessagesImpl } from '../../../src/services/providers/openAIMessageBuilder';
import * as httpClient from '../../../src/services/httpClient';
import { finalizeModelRequest, ensureSingleSystemMessage } from '../../../src/services/promptComposer';
import { buildOAIMessages, formatLlamaMessages } from '../../../src/services/llmMessages';
import { usePromptDiagnostics } from '../../../src/services/promptDiagnostics';
import type { Message } from '../../../src/types';

jest.mock('../../../src/services/httpClient', () => ({
  createStreamingRequest: jest.fn(),
  createNDJSONStreamingRequest: jest.fn(),
  imageToBase64DataUrl: jest.fn(),
  fetchWithTimeout: jest.fn(),
  parseOpenAIMessage: jest.fn((event: { data: string }) => {
    const data = event.data.trim();
    if (data === '[DONE]') return { object: 'done' };
    try { return JSON.parse(data); } catch { return null; }
  }),
}));

const CAPABILITIES = { supportsVision: false, supportsToolCalling: true, supportsThinking: false, acceptsThinkingKwarg: false };

const msg = (id: string, role: Message['role'], content: string, extra: Partial<Message> = {}): Message => ({
  id, role, content, timestamp: 1, ...extra,
});

const mixedMessages: Message[] = [
  msg('s1', 'system', '## Role and rules\nRule alpha: be careful.\n\n## Safety\nNever share secrets.'),
  msg('u1', 'user', 'Build a small page'),
  msg('a1', 'assistant', 'I will check.'),
  msg('s2', 'system', 'Rule beta: give short answers.'),
  msg('s3', 'system', '## Role and rules\nRule alpha: be careful.\n\n## Safety\nNever share secrets.'),
  msg('t1', 'tool', 'File saved', { toolCallId: 'call_1', toolName: 'create_web_page' }),
  msg('s4', 'system', 'Rule beta: give short answers.'),
  msg('u2', 'user', 'Now change the headline'),
];

describe('exactly one system message at every provider boundary', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    usePromptDiagnostics.getState().clear();
  });

  it('sends exactly one system message in the real remote request body and no duplicate guidance', async () => {
    const provider = new OpenAICompatibleProvider('srv', { endpoint: 'http://192.168.1.50:1234', modelId: 'some-model' });
    await provider.loadModel('some-model');
    provider.updateCapabilities({ supportsToolCalling: true });
    const mock = httpClient.createStreamingRequest as jest.Mock;
    mock.mockImplementation((_url, _req, onEvent) => {
      onEvent({ data: '{"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}' });
      return Promise.resolve();
    });
    await provider.generate(mixedMessages, { tools: [] }, { onToken: jest.fn(), onComplete: jest.fn(), onError: jest.fn() });
    const body = mock.mock.calls[0][1].body as { messages: Array<{ role: string; content: unknown }> };
    const systems = body.messages.filter((m) => m.role === 'system');
    expect(systems).toHaveLength(1);
    const systemText = JSON.stringify(systems[0].content);
    expect(systemText).toContain('Rule alpha: be careful.');
    expect(systemText).toContain('Rule beta: give short answers.');
    expect(systemText.match(/Rule alpha: be careful/g)).toHaveLength(1);
    expect(systemText.match(/Rule beta: give short answers/g)).toHaveLength(1);
    expect(body.messages.filter((m) => m.role === 'user').map((m) => JSON.stringify(m.content))).toEqual([
      expect.stringContaining('Build a small page'),
      expect.stringContaining('Now change the headline'),
    ]);
    expect(body.messages.some((m) => m.role === 'tool')).toBe(true);
    expect(body.messages.some((m) => m.role === 'assistant')).toBe(true);
    const last = usePromptDiagnostics.getState().last;
    expect(last?.provider).toBe('remote');
    expect(last?.systemMessages).toBe(1);
    expect(JSON.stringify(last)).not.toContain('Rule alpha');
  });

  it('builds one system message in the remote message builder when called directly', async () => {
    const built = await buildOpenAIMessagesImpl(mixedMessages, {}, CAPABILITIES);
    expect(built.filter((m) => m.role === 'system')).toHaveLength(1);
    expect(built.filter((m) => m.role === 'user')).toHaveLength(2);
  });

  it('keeps one system message and one guidance block in the local llama path', () => {
    const finalized = finalizeModelRequest(mixedMessages, { provider: 'local', record: false }).messages;
    const formatted = formatLlamaMessages(finalized, false);
    expect(formatted.match(/<\|im_start\|>system/g)).toHaveLength(1);
    expect(formatted.match(/Rule alpha: be careful/g)).toHaveLength(1);
    const oai = buildOAIMessages(finalized);
    expect(oai.filter((m) => m.role === 'system')).toHaveLength(1);
    expect(oai.filter((m) => m.role === 'tool')).toEqual([]); // tool results stay in the user role for llama
  });

  it('keeps one system message in the LiteRT path and drops empty systems', () => {
    const finalized = finalizeModelRequest([
      msg('empty', 'system', '   '),
      ...mixedMessages,
    ], { provider: 'litert', record: false }).messages;
    expect(finalized.filter((m) => m.role === 'system')).toHaveLength(1);
    expect(finalized.find((m) => m.role === 'system')?.content).toContain('Rule alpha');
    expect(finalized.find((m) => m.role === 'system')?.content).toContain('Rule beta');
  });

  it('does not let a short system message hide inside a longer one', () => {
    const result = ensureSingleSystemMessage([
      msg('s1', 'system', 'You are helpful.'),
      msg('s2', 'system', 'You are helpful. Follow the safety rules.'),
    ]);
    expect(result.messages.find((m) => m.role === 'system')?.content).toContain('Follow the safety rules.');
    expect(result.messages.find((m) => m.role === 'system')?.content).toContain('You are helpful.');
  });
});

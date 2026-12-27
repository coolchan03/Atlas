/** Gemma 4 text + tools + thinking streaming: raw channel output is split without leaking tags. */
import { resetStores } from '../../utils/testHelpers';
import { createUserMessage } from '../../utils/factories';
import { generateWithToolsImpl, type ToolGenerationDeps } from '../../../src/services/llmToolGeneration';
import type { Message } from '../../../src/types';

const TOOLS = [{
  type: 'function',
  function: { name: 'calculator', description: 'Calculate', parameters: { type: 'object', properties: { expression: { type: 'string' } } } },
}];

function gemmaDeps(completion: jest.Mock): ToolGenerationDeps {
  const deps: ToolGenerationDeps = {
    context: { completion }, isGenerating: false, isThinkingEnabled: true, isGemma4Model: true,
    disableCtxShift: false, modelPath: '/models/gemma-4-E4B-Q4_K_M.gguf', contextLength: 4096,
    manageContextWindow: jest.fn(async (msgs: Message[]) => msgs),
    convertToOAIMessages: jest.fn((msgs: Message[]) => msgs.map((m) => ({ role: m.role, content: m.content }))),
    setPerformanceStats: jest.fn(),
    setIsGenerating: jest.fn((v: boolean) => { deps.isGenerating = v; }),
  };
  return deps;
}

/** Emits raw tokens in chunks cut at arbitrary points, as a byte-pair tokenizer does. */
function streamRaw(completion: jest.Mock, raw: string, cut: number, result: Record<string, unknown> = {}) {
  completion.mockImplementation(async (_params: any, cb: any) => {
    for (let i = 0; i < raw.length; i += cut) cb({ token: raw.slice(i, i + cut) });
    return { text: raw, ...result };
  });
}

const RAW_CHANNEL = '<|channel>thought\nThink about 2 plus 2<channel|>The answer is 4.';

describe('Gemma 4 channel parsing in the tool generation path', () => {
  beforeEach(() => { jest.clearAllMocks(); resetStores(); });

  it('splits a raw streamed thought channel across uneven chunks with no marker leak', async () => {
    const completion = jest.fn();
    streamRaw(completion, RAW_CHANNEL, 3);
    const content: string[] = [];
    const reasoning: string[] = [];
    const result = await generateWithToolsImpl(gemmaDeps(completion), [createUserMessage('2+2?')], {
      tools: TOOLS,
      onStream: (chunk) => {
        if (chunk.content) content.push(chunk.content);
        if (chunk.reasoningContent) reasoning.push(chunk.reasoningContent);
      },
    });
    expect(result.fullResponse).toBe('The answer is 4.');
    expect(content.join('')).toBe('The answer is 4.');
    expect(reasoning.join('')).toBe('Think about 2 plus 2');
    expect(content.join('')).not.toMatch(/<\|channel|<channel\|>/);
  });

  it('keeps reasoning out of the answer and suppresses tool-call tokens split across chunks', async () => {
    const raw = '<|channel>thought\nI should use the calculator<channel|>Let me check.'
      + '<|tool_call>{"name":"calculator","arguments":{"expression":"2+2"}}<tool_call|>';
    const completion = jest.fn();
    streamRaw(completion, raw, 4, {
      tool_calls: [{ id: 'tc1', function: { name: 'calculator', arguments: '{"expression":"2+2"}' } }],
    });
    const content: string[] = [];
    const reasoning: string[] = [];
    const result = await generateWithToolsImpl(gemmaDeps(completion), [createUserMessage('2+2?')], {
      tools: TOOLS,
      onStream: (chunk) => {
        if (chunk.content) content.push(chunk.content);
        if (chunk.reasoningContent) reasoning.push(chunk.reasoningContent);
      },
    });
    expect(result.fullResponse).toBe('Let me check.');
    expect(content.join('')).toBe('Let me check.');
    expect(reasoning.join('')).toBe('I should use the calculator');
    expect(result.toolCalls).toHaveLength(1);
    expect(result.toolCalls[0]).toMatchObject({ name: 'calculator', arguments: { expression: '2+2' } });
  });

  it('parses the raw combined fallback when no tokens streamed', async () => {
    const raw = `<|channel>thought\nreasoning here<channel|>Clean answer. <|tool_call>{"name":"calculator","arguments":{"expression":"2+2"}}<tool_call|>`;
    const completion = jest.fn().mockResolvedValue({
      text: raw,
      tool_calls: [{ id: 'tc2', function: { name: 'calculator', arguments: '{"expression":"2+2"}' } }],
    });
    const result = await generateWithToolsImpl(gemmaDeps(completion), [createUserMessage('2+2?')], { tools: TOOLS });
    expect(result.fullResponse).toBe('Clean answer.');
    expect(result.fullResponse).not.toMatch(/<\|channel|channel\|/);
    expect(result.toolCalls[0].name).toBe('calculator');
  });

  it('keeps the native separated answer and reasoning when llama.rn parsed the channel itself', async () => {
    const completion = jest.fn(async (_p: any, cb: any) => {
      cb({ token: 'think', reasoning_content: 'native thought' });
      cb({ token: 'Hello', content: 'Hello' });
      return { content: 'Hello', reasoning_content: 'native thought' };
    });
    const content: string[] = [];
    const reasoning: string[] = [];
    const result = await generateWithToolsImpl(gemmaDeps(completion), [createUserMessage('Hi')], {
      tools: TOOLS,
      onStream: (chunk) => {
        if (chunk.content) content.push(chunk.content);
        if (chunk.reasoningContent) reasoning.push(chunk.reasoningContent);
      },
    });
    expect(result.fullResponse).toBe('Hello');
    expect(content.join('')).toBe('Hello');
    expect(reasoning.join('')).toBe('native thought');
  });

  it('keeps ordinary HTML angle-bracket text but strips a leaked <channel> control token', async () => {
    // `<channel>` is a Gemma control token that leaked on installed builds; normal HTML must survive.
    const raw = 'Use <div> and <b>bold</b> tags. <channel>Done';
    const completion = jest.fn();
    streamRaw(completion, raw, 5);
    const result = await generateWithToolsImpl(gemmaDeps(completion), [createUserMessage('HTML?')], { tools: TOOLS });
    expect(result.fullResponse).toBe('Use <div> and <b>bold</b> tags. Done');
    expect(result.fullResponse).not.toContain('<channel>');
  });

  it('uses auto reasoning format for Gemma 4 with thinking enabled', async () => {
    const completion = jest.fn().mockResolvedValue({ text: 'OK' });
    await generateWithToolsImpl(gemmaDeps(completion), [createUserMessage('Hi')], { tools: TOOLS });
    expect(completion.mock.calls[0][0]).toMatchObject({ enable_thinking: true, reasoning_format: 'auto' });
  });
});

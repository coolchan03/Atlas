/**
 * Local API bridge integration: a host message reaches the ask callback, tokens and the final reply go back.
 */
import {
  isLocalApiSupported, registerDesktopApiBridge, type LocalApiChatRequest, type LocalApiHelpers, type LocalApiIncoming,
} from '../../../src/services/apiServer/localApiBridge';

type Listener = (message: LocalApiIncoming, helpers: LocalApiHelpers) => void;
let listener: Listener | null = null;
let unsubscribe: jest.Mock;

beforeEach(() => {
  listener = null;
  unsubscribe = jest.fn();
  (globalThis as { atlasHost?: unknown }).atlasHost = {
    api: { onRequest: (cb: Listener) => { listener = cb; return unsubscribe; } },
  };
});

afterEach(() => {
  delete (globalThis as { atlasHost?: unknown }).atlasHost;
});

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function send(message: LocalApiIncoming): { token: jest.Mock; respond: jest.Mock } {
  const token = jest.fn();
  const respond = jest.fn();
  listener?.(message, { sendToken: token, respond });
  return { token, respond };
}

describe('registerDesktopApiBridge', () => {
  it('reports support only when the host bridge exists', () => {
    expect(isLocalApiSupported()).toBe(true);
    delete (globalThis as { atlasHost?: unknown }).atlasHost;
    expect(isLocalApiSupported()).toBe(false);
    expect(registerDesktopApiBridge(async () => 'x')).toEqual(expect.any(Function));
  });

  it('answers model list requests without calling the model', () => {
    registerDesktopApiBridge(async () => 'unused', { models: () => ['model-a', 'model-b'] });
    const { respond } = send({ id: '1', kind: 'models' });
    expect(respond).toHaveBeenCalledWith({ models: ['model-a', 'model-b'] });
  });

  it('turns a chat request into a clean ask call and sends tokens and the final answer', async () => {
    const ask = jest.fn(async (request: LocalApiChatRequest, onToken: (token: string) => void) => {
      onToken('Hel');
      onToken('lo');
      return { content: request.messages[0].content === 'hello' ? 'Hello' : '', model: 'model-a' };
    });
    registerDesktopApiBridge(ask);
    const { token, respond } = send({
      id: '2', kind: 'chat',
      payload: {
        messages: [{ role: 'user', content: 'hello' }, { role: 7, content: 9 }, null],
        model: 'model-a', temperature: 0.4, max_tokens: 128.9,
      },
    });
    await settle();
    expect(ask).toHaveBeenCalledWith(
      { messages: [{ role: 'user', content: 'hello' }, { role: '7', content: '9' }], model: 'model-a', temperature: 0.4, maxTokens: 128 },
      expect.any(Function),
    );
    expect(token).toHaveBeenCalledWith('Hel');
    expect(respond).toHaveBeenCalledWith({ content: 'Hello', model: 'model-a' });
  });

  it('accepts a plain string answer and reports model errors', async () => {
    const ask = jest.fn()
      .mockResolvedValueOnce('Plain answer')
      .mockRejectedValueOnce(new Error('The model is not loaded.'));
    registerDesktopApiBridge(ask, {});
    const first = send({ id: '3', kind: 'chat', payload: { messages: [{ role: 'user', content: 'a' }] } });
    await settle();
    expect(first.respond).toHaveBeenCalledWith({ content: 'Plain answer' });
    const second = send({ id: '4', kind: 'chat', payload: {} });
    await settle();
    expect(ask).toHaveBeenLastCalledWith({ messages: [] }, expect.any(Function));
    expect(second.respond).toHaveBeenCalledWith({ error: 'The model is not loaded.' });
  });

  it('returns the host unsubscribe function', () => {
    const off = registerDesktopApiBridge(async () => 'x');
    off();
    expect(unsubscribe).toHaveBeenCalled();
  });
});

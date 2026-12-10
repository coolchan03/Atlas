import { askOpenClaw, modelFor, OPENCLAW_DEFAULT_MODEL } from '../../../src/services/openclaw/openclawClient';

describe('OpenClaw agent choice', () => {
  it('names the agent in the model field, and uses the default agent when none is named', () => {
    expect(modelFor({ baseUrl: 'http://x:1', token: 't', agent: 'main' })).toBe('openclaw/main');
    expect(modelFor({ baseUrl: 'http://x:1', token: 't', agent: '  ' })).toBe(OPENCLAW_DEFAULT_MODEL);
    expect(modelFor({ baseUrl: 'http://x:1', token: 't' })).toBe(OPENCLAW_DEFAULT_MODEL);
  });

  it('sends the chosen agent in the request body', async () => {
    let sent = '';
    await askOpenClaw({ baseUrl: 'http://192.168.1.20:18789', token: 't', agent: 'main' }, [{ role: 'user', content: 'hi' }],
      async (_url, init) => { sent = init.body; return { status: 200, text: async () => JSON.stringify({ choices: [{ message: { content: 'ok' } }] }) }; });
    expect(JSON.parse(sent).model).toBe('openclaw/main');
  });
});

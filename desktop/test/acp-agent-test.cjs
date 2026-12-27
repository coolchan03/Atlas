'use strict';
// ACP agent protocol: JSON-RPC over stdio methods for initialize, sessions, prompts, updates, cancel and errors.
const assert = require('node:assert');
const { create, chunksOf } = require('../lib/acpAgent.cjs');

(async () => {
  assert.deepStrictEqual(chunksOf('abcdef', 4), ['abcd', 'ef']);
  assert.deepStrictEqual(chunksOf('', 4), []);
  assert.throws(() => create({ chat: async () => '' }), /send function/);
  assert.throws(() => create({ send: () => {} }), /chat function/);

  const sent = [];
  let mode = 'ok';
  const agent = create({
    send: (message) => sent.push(message),
    chat: async ({ text, cwd, signal }) => {
      if (mode === 'wait') {
        return await new Promise((resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('aborted')));
          setTimeout(() => resolve('late'), 200);
        });
      }
      if (mode === 'fail') throw new Error('model down');
      return `[${cwd}] ${text}`;
    },
  });
  const last = () => sent[sent.length - 1];

  // initialize, authenticate and ping.
  await agent.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: 99 } });
  assert.deepStrictEqual(last(), {
    jsonrpc: '2.0', id: 1,
    result: {
      protocolVersion: 1,
      agentCapabilities: { loadSession: false, promptCapabilities: { image: false, audio: false, embeddedContext: false } },
      authMethods: [],
    },
  });
  await agent.handle({ jsonrpc: '2.0', id: 2, method: 'authenticate', params: { methodId: 'none' } });
  assert.deepStrictEqual(last(), { jsonrpc: '2.0', id: 2, result: {} });
  await agent.handle({ jsonrpc: '2.0', id: 3, method: 'ping' });
  assert.deepStrictEqual(last(), { jsonrpc: '2.0', id: 3, result: {} });
  await agent.handle({ jsonrpc: '2.0', id: 4, method: 'nope/method' });
  assert.strictEqual(last().error.code, -32601);

  // Invalid requests: an object with an id gets -32600, a notification with no id is ignored.
  await agent.handle('not an object');
  await agent.handle({ jsonrpc: '1.0', id: 5, method: 'ping' });
  assert.strictEqual(last().error.code, -32600);
  await agent.handle({ jsonrpc: '2.0', method: 'notifications/anything' });
  assert.strictEqual(sent.filter((m) => m.id === 5 || m.id === undefined).length, 1);

  // New session, then a prompt with text, notification and image content parts.
  await agent.handle({ jsonrpc: '2.0', id: 6, method: 'session/new', params: { cwd: '/work', mcpServers: [] } });
  const sessionId = last().result.sessionId;
  assert.ok(sessionId.startsWith('atlas-'));
  assert.strictEqual(typeof last().result.sessionId, 'string');

  await agent.handle({ jsonrpc: '2.0', id: 7, method: 'session/prompt', params: {
    sessionId, prompt: [{ type: 'text', text: 'First' }, { type: 'image', data: 'x' }, { type: 'text', text: 'Second' }],
  } });
  const updates = sent.filter((m) => m.method === 'session/update');
  assert.strictEqual(updates.length, 1);
  assert.deepStrictEqual(updates[0].params, {
    sessionId,
    update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: '[/work] First\nSecond' } },
  });
  assert.deepStrictEqual(last(), { jsonrpc: '2.0', id: 7, result: { stopReason: 'end_turn' } });

  // Long answers arrive in several update chunks, in order.
  const longId = 'L'.repeat(900);
  await agent.handle({ jsonrpc: '2.0', id: 8, method: 'session/prompt', params: { sessionId, prompt: [{ type: 'text', text: longId }] } });
  const longUpdates = sent.filter((m) => m.method === 'session/update' && m.params.update.content.text.includes('L')).slice(-3);
  assert.strictEqual(longUpdates.length, 3);
  assert.strictEqual(longUpdates.map((m) => m.params.update.content.text).join('').length, longId.length + '[/work] '.length);

  // Unknown session and empty prompt are rejected with -32602.
  await agent.handle({ jsonrpc: '2.0', id: 9, method: 'session/prompt', params: { sessionId: 'missing', prompt: [{ type: 'text', text: 'x' }] } });
  assert.strictEqual(last().error.code, -32602);
  await agent.handle({ jsonrpc: '2.0', id: 10, method: 'session/prompt', params: { sessionId, prompt: [{ type: 'image', data: 'x' }] } });
  assert.strictEqual(last().error.code, -32602);

  // A failed model call is a JSON-RPC internal error.
  mode = 'fail';
  const before = sent.length;
  await agent.handle({ jsonrpc: '2.0', id: 11, method: 'session/prompt', params: { sessionId, prompt: [{ type: 'text', text: 'x' }] } });
  assert.strictEqual(sent[before].error.code, -32603);
  assert.match(sent[before].error.message, /model down/);

  // Cancel during a slow prompt ends with stopReason cancelled.
  mode = 'wait';
  const pending = agent.handle({ jsonrpc: '2.0', id: 12, method: 'session/prompt', params: { sessionId, prompt: [{ type: 'text', text: 'slow' }] } });
  await new Promise((resolve) => setTimeout(resolve, 10));
  await agent.handle({ jsonrpc: '2.0', method: 'session/cancel', params: { sessionId } });
  await pending;
  assert.deepStrictEqual(last(), { jsonrpc: '2.0', id: 12, result: { stopReason: 'cancelled' } });
  await agent.handle({ jsonrpc: '2.0', method: 'session/cancel', params: { sessionId: 'missing' } });

  console.log('acp-agent tests passed');
})().catch((error) => { console.error(error); process.exit(1); });

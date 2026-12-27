'use strict';
// Local OpenAI-compatible API server: validation, auth, chat, streaming and shutdown, over real loopback HTTP.
const assert = require('node:assert');
const api = require('../lib/apiServer.cjs');

function sseEvents(text) {
  return text.split('\n\n').map((block) => block.trim()).filter((block) => block.startsWith('data: ')).map((block) => block.slice(6));
}

(async () => {
  // Request validation.
  assert.throws(() => api.validateChatRequest(null), /JSON object/);
  assert.throws(() => api.validateChatRequest({ messages: [] }), /non-empty/);
  assert.throws(() => api.validateChatRequest({ messages: [{ role: 'robot', content: 'hi' }] }), /Unsupported message role/);
  assert.throws(() => api.validateChatRequest({ messages: [{ role: 'user', content: 5 }] }), /text content/);
  assert.throws(() => api.validateChatRequest({ messages: [{ role: 'user', content: 'hi' }, null] }), /must be an object/);
  const tooMany = Array.from({ length: 201 }, () => ({ role: 'user', content: 'x' }));
  assert.throws(() => api.validateChatRequest({ messages: tooMany }), /Too many messages/);
  const cleaned = api.validateChatRequest({
    model: ' m1 ',
    messages: [{ role: 'developer', content: 'be brief' }, { role: 'user', content: [{ type: 'text', text: 'a' }, { type: 'image_url' }, { type: 'text', text: 'b' }] }],
    stream: true, temperature: 9, max_tokens: 12.8,
  });
  assert.deepStrictEqual(cleaned, {
    messages: [{ role: 'system', content: 'be brief' }, { role: 'user', content: 'a\nb' }],
    model: 'm1', stream: true, temperature: 2, max_tokens: 12,
  });
  assert.deepStrictEqual(api.validateChatRequest({ messages: [{ role: 'user', content: 'hi' }], temperature: -3, max_tokens: -1, stream: 'yes' }),
    { messages: [{ role: 'user', content: 'hi' }], model: '', stream: false, temperature: 0 });

  // Token compare, usage estimate and chunks.
  assert.strictEqual(api.tokenMatches('secret', 'secret'), true);
  assert.strictEqual(api.tokenMatches('secret', 'secreT'), false);
  assert.strictEqual(api.tokenMatches('secret', 'sec'), false);
  assert.strictEqual(api.tokenMatches('', ''), false);
  assert.deepStrictEqual(api.estimateUsage([{ content: '12345678' }], 'abcd'), { prompt_tokens: 2, completion_tokens: 1, total_tokens: 3 });
  assert.deepStrictEqual(api.splitForStream('abcdefgh', 3), ['abc', 'def', 'gh']);

  // Real server on a free loopback port.
  let failuresBefore = 0;
  const server = api.create({
    token: 'secret-token',
    port: 0,
    models: async () => ['model-a', 'model-b'],
    chat: async (request, onToken) => {
      const text = request.messages[request.messages.length - 1].content;
      if (text === 'fail-json') throw new Error('The model failed.');
      if (text === 'fail-stream') { onToken('part'); throw new Error('Stream failed.'); }
      if (text === 'streamed') { onToken('Hel'); onToken('lo'); return 'Hello'; }
      if (text === 'plain') failuresBefore++;
      return `echo ${text}`;
    },
    log: () => {},
  });
  const status = await server.start();
  assert.strictEqual(status.running, true);
  assert.strictEqual(status.host, '127.0.0.1');
  assert.strictEqual(status.url, `http://127.0.0.1:${status.port}/v1`);
  assert.deepStrictEqual(await server.start(), status, 'starting twice is harmless');
  const base = `http://127.0.0.1:${status.port}`;
  const auth = { Authorization: 'Bearer secret-token', 'Content-Type': 'application/json' };

  try {
    const health = await fetch(`${base}/health`);
    assert.strictEqual(health.status, 200);
    assert.deepStrictEqual(await health.json(), { ok: true, name: 'Atlantis' });

    const noAuth = await fetch(`${base}/v1/models`);
    assert.strictEqual(noAuth.status, 401);
    assert.strictEqual((await noAuth.json()).error.type, 'authentication_error');

    const wrongAuth = await fetch(`${base}/v1/models`, { headers: { Authorization: 'Bearer nope' } });
    assert.strictEqual(wrongAuth.status, 401);

    const models = await fetch(`${base}/v1/models`, { headers: auth });
    assert.deepStrictEqual(await models.json(), { object: 'list', data: [{ id: 'model-a', object: 'model', owned_by: 'atlas' }, { id: 'model-b', object: 'model', owned_by: 'atlas' }] });
    const altModels = await fetch(`${base}/models`, { headers: { 'x-api-key': 'secret-token' } });
    assert.strictEqual(altModels.status, 200);

    const cors = await fetch(`${base}/v1/chat/completions`, { method: 'OPTIONS' });
    assert.strictEqual(cors.status, 204);
    assert.strictEqual(cors.headers.get('access-control-allow-origin'), '*');

    const plain = await fetch(`${base}/v1/chat/completions`, {
      method: 'POST', headers: auth, body: JSON.stringify({ model: 'model-a', messages: [{ role: 'user', content: 'plain' }] }),
    });
    assert.strictEqual(plain.status, 200);
    const plainJson = await plain.json();
    assert.strictEqual(plainJson.object, 'chat.completion');
    assert.strictEqual(plainJson.model, 'model-a');
    assert.strictEqual(plainJson.choices[0].message.content, 'echo plain');
    assert.strictEqual(plainJson.choices[0].finish_reason, 'stop');
    assert.ok(plainJson.id.startsWith('chatcmpl-'));
    assert.ok(plainJson.usage.total_tokens >= 1);
    assert.strictEqual(failuresBefore, 1);

    const noModel = await fetch(`${base}/v1/chat/completions`, {
      method: 'POST', headers: auth, body: JSON.stringify({ messages: [{ role: 'user', content: 'plain' }] }),
    });
    assert.strictEqual((await noModel.json()).model, 'atlas');

    // Streaming: live tokens from the model are sent as chunks and the content is not sent again.
    const streamed = await fetch(`${base}/v1/chat/completions`, {
      method: 'POST', headers: auth, body: JSON.stringify({ model: 'model-a', stream: true, messages: [{ role: 'user', content: 'streamed' }] }),
    });
    assert.strictEqual(streamed.status, 200);
    assert.ok(streamed.headers.get('content-type').startsWith('text/event-stream'));
    const events = sseEvents(await streamed.text());
    assert.strictEqual(events[events.length - 1], '[DONE]');
    const chunks = events.slice(0, -1).map((e) => JSON.parse(e));
    assert.strictEqual(chunks[0].object, 'chat.completion.chunk');
    assert.strictEqual(chunks[0].choices[0].delta.role, 'assistant');
    const streamedText = chunks.map((c) => (c.choices && c.choices[0] && c.choices[0].delta && c.choices[0].delta.content) || '').join('');
    assert.strictEqual(streamedText, 'Hello');
    assert.strictEqual(chunks[chunks.length - 1].choices[0].finish_reason, 'stop');

    // Streaming when the handler does not call onToken: the answer is split into chunks.
    const plainStream = await fetch(`${base}/v1/chat/completions`, {
      method: 'POST', headers: auth, body: JSON.stringify({ stream: true, messages: [{ role: 'user', content: 'plain' }] }),
    });
    const plainEvents = sseEvents(await plainStream.text()).slice(0, -1).map((e) => JSON.parse(e));
    assert.strictEqual(plainEvents.map((c) => (c.choices[0].delta.content) || '').join(''), 'echo plain');

    // Errors: JSON error before headers, SSE error frame after headers.
    const failed = await fetch(`${base}/v1/chat/completions`, {
      method: 'POST', headers: auth, body: JSON.stringify({ messages: [{ role: 'user', content: 'fail-json' }] }),
    });
    assert.strictEqual(failed.status, 500);
    assert.strictEqual((await failed.json()).error.type, 'server_error');
    const failedStream = await fetch(`${base}/v1/chat/completions`, {
      method: 'POST', headers: auth, body: JSON.stringify({ stream: true, messages: [{ role: 'user', content: 'fail-stream' }] }),
    });
    const failedEvents = sseEvents(await failedStream.text());
    assert.ok(failedEvents.some((event) => event.includes('Stream failed.')));
    assert.strictEqual(failedEvents[failedEvents.length - 1], '[DONE]');

    const badJson = await fetch(`${base}/v1/chat/completions`, { method: 'POST', headers: auth, body: '{oops' });
    assert.strictEqual(badJson.status, 400);
    const badBody = await fetch(`${base}/v1/chat/completions`, { method: 'POST', headers: auth, body: JSON.stringify({ messages: [] }) });
    assert.strictEqual(badBody.status, 400);
    const missing = await fetch(`${base}/v1/other`, { headers: auth });
    assert.strictEqual(missing.status, 404);
    const tooBig = await fetch(`${base}/v1/chat/completions`, { method: 'POST', headers: auth, body: 'x'.repeat(api.MAX_BODY_BYTES + 10) }).catch((e) => ({ status: 413, error: e }));
    assert.strictEqual(tooBig.status, 413);
  } finally {
    await server.stop();
  }
  assert.strictEqual(server.status().running, false);
  await assert.rejects(fetch(`${base}/health`));

  // A server needs a token and a chat handler before it starts.
  await assert.rejects(api.create({ chat: async () => '' }).start(), /needs a token/);
  await assert.rejects(api.create({ token: 't' }).start(), /needs the app/);
  console.log('api-server tests passed');
})().catch((error) => { console.error(error); process.exit(1); });

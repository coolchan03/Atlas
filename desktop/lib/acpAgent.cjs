'use strict';
/**
 * Minimal Agent Client Protocol (ACP) server for Atlantis: JSON-RPC 2.0 messages, one JSON object per line, over a
 * pair of text streams. Editors that speak ACP can start `desktop/scripts/acp-agent.cjs` and send prompts; the agent
 * forwards them to the local Atlantis API server and streams the answer back as `session/update` notifications.
 *
 * Supported methods: initialize, authenticate, session/new, session/prompt, session/cancel (notification), ping.
 */
function chunksOf(text, size = 400) {
  const pieces = [];
  const value = String(text || '');
  for (let i = 0; i < value.length; i += size) pieces.push(value.slice(i, i + size));
  return pieces;
}

/**
 * options:
 *   send      (message) => void          writes one JSON-RPC message to the client
 *   chat      async ({ sessionId, cwd, text, signal }) => answer text
 *   protocolVersion  number advertised in initialize (default 1)
 */
function create(options = {}) {
  if (typeof options.send !== 'function') throw new Error('ACP needs a send function.');
  if (typeof options.chat !== 'function') throw new Error('ACP needs a chat function.');
  const send = options.send;
  const chat = options.chat;
  const protocolVersion = Number(options.protocolVersion) || 1;
  const sessions = new Map();
  let nextId = 1;

  const reply = (id, result) => send({ jsonrpc: '2.0', id, result });
  const fail = (id, code, message) => send({ jsonrpc: '2.0', id, error: { code, message } });

  async function prompt(id, params) {
    const sessionId = String(params.sessionId || '');
    const session = sessions.get(sessionId);
    if (!session) { fail(id, -32602, 'Unknown session. Call session/new first.'); return; }
    const blocks = Array.isArray(params.prompt) ? params.prompt : [];
    const text = blocks.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n').trim();
    if (!text) { fail(id, -32602, 'The prompt has no text.'); return; }
    const controller = new AbortController();
    session.controller = controller;
    try {
      const answer = String(await chat({ sessionId, cwd: session.cwd, text, signal: controller.signal }) || '');
      if (controller.signal.aborted) { reply(id, { stopReason: 'cancelled' }); return; }
      for (const piece of chunksOf(answer)) {
        send({ jsonrpc: '2.0', method: 'session/update', params: { sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: piece } } } });
      }
      reply(id, { stopReason: 'end_turn' });
    } catch (error) {
      if (controller.signal.aborted) { reply(id, { stopReason: 'cancelled' }); return; }
      fail(id, -32603, String(error && error.message || error || 'The model failed.'));
    } finally {
      session.controller = null;
    }
  }

  async function handle(message) {
    if (!message || typeof message !== 'object' || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
      if (message && typeof message === 'object' && message.id !== undefined) fail(message.id, -32600, 'Invalid JSON-RPC request.');
      return;
    }
    const { id, method } = message;
    const params = message.params && typeof message.params === 'object' ? message.params : {};
    if (method === 'session/cancel') {
      const session = sessions.get(String(params.sessionId || ''));
      if (session && session.controller) session.controller.abort();
      return;
    }
    if (id === undefined) return; // a notification: no response
    try {
      if (method === 'initialize') {
        reply(id, {
          protocolVersion,
          agentCapabilities: { loadSession: false, promptCapabilities: { image: false, audio: false, embeddedContext: false } },
          authMethods: [],
        });
        return;
      }
      if (method === 'authenticate') { reply(id, {}); return; }
      if (method === 'session/new') {
        const sessionId = `atlas-${nextId++}`;
        sessions.set(sessionId, { cwd: typeof params.cwd === 'string' ? params.cwd : '', controller: null });
        reply(id, { sessionId });
        return;
      }
      if (method === 'session/prompt') { await prompt(id, params); return; }
      if (method === 'ping') { reply(id, {}); return; }
      fail(id, -32601, `Method not found: ${method}`);
    } catch (error) {
      fail(id, -32603, String(error && error.message || error || 'Internal error'));
    }
  }

  return { handle, sessions };
}

module.exports = { create, chunksOf };

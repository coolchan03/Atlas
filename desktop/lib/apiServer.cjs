'use strict';
/**
 * Local OpenAI-compatible API server for the Windows app.
 *
 * Other programs on the same PC (editors, scripts, the ACP agent) can ask Atlantis's active model for answers over
 * HTTP on the loopback address only: 127.0.0.1. Every request needs the bearer token made by the app. The server
 * itself does not run a model: the renderer answers each chat request through the bridge in main.cjs.
 *
 * Endpoints:
 *   GET  /v1/models            list the model ids the app offers
 *   POST /v1/chat/completions  OpenAI chat request; stream:true gives Server-Sent Events
 *   GET  /health               liveness check (no token needed, no data returned)
 */
const http = require('node:http');
const crypto = require('node:crypto');

const HOST = '127.0.0.1';
const DEFAULT_PORT = 8787;
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const MAX_MESSAGES = 200;
const MAX_TEXT_CHARS = 400000;
const ROLES = new Set(['system', 'user', 'assistant', 'tool', 'developer']);

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

/** A constant-time compare so a wrong token cannot be guessed by timing. */
function tokenMatches(expected, given) {
  const a = Buffer.from(String(expected || ''));
  const b = Buffer.from(String(given || ''));
  return a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Reads the token from `Authorization: Bearer ...` or `x-api-key`. */
function requestToken(req) {
  const auth = String(req.headers.authorization || '');
  const match = /^Bearer\s+(.+)$/i.exec(auth);
  if (match) return match[1].trim();
  const key = req.headers['x-api-key'];
  return typeof key === 'string' ? key.trim() : '';
}

/** Checks and cleans one OpenAI chat completion request body. */
function validateChatRequest(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw httpError(400, 'The request body must be a JSON object.');
  if (!Array.isArray(body.messages) || body.messages.length === 0) throw httpError(400, 'messages must be a non-empty list.');
  if (body.messages.length > MAX_MESSAGES) throw httpError(400, `Too many messages (at most ${MAX_MESSAGES}).`);
  const messages = [];
  let totalChars = 0;
  for (const item of body.messages) {
    if (!item || typeof item !== 'object') throw httpError(400, 'Each message must be an object.');
    const role = String(item.role || '');
    if (!ROLES.has(role)) throw httpError(400, `Unsupported message role: ${role || '(none)'}`);
    let content = item.content;
    if (Array.isArray(content)) content = content.map((part) => (part && typeof part.text === 'string' ? part.text : '')).filter(Boolean).join('\n');
    if (typeof content !== 'string') throw httpError(400, 'Each message needs text content.');
    totalChars += content.length;
    if (totalChars > MAX_TEXT_CHARS) throw httpError(400, 'The messages are too long.');
    messages.push({ role: role === 'developer' ? 'system' : role, content });
  }
  const out = {
    messages,
    model: typeof body.model === 'string' ? body.model.trim().slice(0, 200) : '',
    stream: body.stream === true,
  };
  if (typeof body.temperature === 'number' && Number.isFinite(body.temperature)) out.temperature = Math.min(2, Math.max(0, body.temperature));
  if (typeof body.max_tokens === 'number' && Number.isFinite(body.max_tokens) && body.max_tokens > 0) out.max_tokens = Math.floor(body.max_tokens);
  return out;
}

/** A rough usage record; hosts that do not report tokens are marked as estimates by their count only. */
function estimateUsage(messages, reply) {
  const prompt = messages.reduce((n, m) => n + Math.ceil(String(m.content || '').length / 4), 0);
  const completion = Math.ceil(String(reply || '').length / 4);
  return { prompt_tokens: prompt, completion_tokens: completion, total_tokens: prompt + completion };
}

/** Cuts an answer into small pieces for streaming clients when the model could not stream live. */
function splitForStream(text, size = 48) {
  const pieces = [];
  const value = String(text || '');
  for (let i = 0; i < value.length; i += size) pieces.push(value.slice(i, i + size));
  return pieces;
}

function baseHeaders(extra = {}) {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-api-key',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    ...extra,
  };
}

function sendJson(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, baseHeaders({ 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(text) }));
  res.end(text);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) { reject(httpError(413, 'The request body is too large.')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function writeChunk(res, payload) {
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

async function sendStream(res, request, options) {
  const id = `chatcmpl-${crypto.randomUUID()}`;
  const created = Math.floor(Date.now() / 1000);
  const model = request.model || (await options.defaultModel()) || 'atlas';
  res.writeHead(200, baseHeaders({
    'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive',
  }));
  const chunk = (choices) => ({ id, object: 'chat.completion.chunk', created, model, choices });
  writeChunk(res, chunk([{ index: 0, delta: { role: 'assistant' }, finish_reason: null }]));
  let streamed = false;
  const onToken = (token) => {
    if (typeof token !== 'string' || !token) return;
    streamed = true;
    writeChunk(res, chunk([{ index: 0, delta: { content: token }, finish_reason: null }]));
  };
  try {
    const result = await options.chat(request, onToken);
    const text = typeof result === 'string' ? result : String(result?.content ?? '');
    if (!streamed) for (const piece of splitForStream(text)) onToken(piece);
    writeChunk(res, chunk([{ index: 0, delta: {}, finish_reason: 'stop' }]));
    res.write('data: [DONE]\n\n');
  } catch (error) {
    writeChunk(res, { error: { message: String(error && error.message || error || 'The model failed.'), type: 'server_error' } });
    res.write('data: [DONE]\n\n');
  }
  res.end();
}

async function sendCompletion(res, request, options) {
  const id = `chatcmpl-${crypto.randomUUID()}`;
  const created = Math.floor(Date.now() / 1000);
  const model = request.model || (await options.defaultModel()) || 'atlas';
  const result = await options.chat(request, () => {});
  const text = typeof result === 'string' ? result : String(result?.content ?? '');
  sendJson(res, 200, {
    id, object: 'chat.completion', created, model: (result && result.model) || model,
    choices: [{ index: 0, message: { role: 'assistant', content: text }, finish_reason: 'stop' }],
    usage: estimateUsage(request.messages, text),
  });
}

async function handleRequest(req, res, options) {
  if (req.method === 'OPTIONS') { res.writeHead(204, baseHeaders()); res.end(); return; }
  const url = new URL(req.url || '/', `http://${HOST}`);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  if (req.method === 'GET' && path === '/health') { sendJson(res, 200, { ok: true, name: 'Atlantis' }); return; }
  if (!tokenMatches(options.token, requestToken(req))) {
    sendJson(res, 401, { error: { message: 'Invalid or missing API key. Use the token shown in Atlantis settings.', type: 'authentication_error' } });
    return;
  }
  if (req.method === 'GET' && (path === '/v1/models' || path === '/models')) {
    const models = await options.models();
    sendJson(res, 200, { object: 'list', data: models.map((id) => ({ id, object: 'model', owned_by: 'atlas' })) });
    return;
  }
  if (req.method === 'POST' && (path === '/v1/chat/completions' || path === '/chat/completions')) {
    let parsed;
    try { parsed = JSON.parse(await readBody(req)); } catch (error) {
      if (error && error.status) throw error;
      throw httpError(400, 'The request body must be valid JSON.');
    }
    const request = validateChatRequest(parsed);
    if (request.stream) await sendStream(res, request, options);
    else await sendCompletion(res, request, options);
    return;
  }
  sendJson(res, 404, { error: { message: `No API route for ${req.method} ${path}.`, type: 'invalid_request_error' } });
}

/**
 * Creates the server. Options:
 *   token         the bearer token (string) or a function that returns it
 *   chat          async (request, onToken) => string | { content, model }; request = { model, messages, temperature?, max_tokens? }
 *   models        async () => string[]
 *   defaultModel  optional async () => string
 *   port          port number (default 8787; 0 picks a free port for tests)
 *   log           optional (line) => void
 */
function create(options = {}) {
  const valid = () => ({
    token: typeof options.token === 'function' ? String(options.token() || '') : String(options.token || ''),
    chat: options.chat,
    models: async () => (typeof options.models === 'function' ? (await options.models()) || [] : []),
    defaultModel: typeof options.defaultModel === 'function' ? options.defaultModel : async () => '',
    log: typeof options.log === 'function' ? options.log : () => {},
  });
  const listenPort = () => Number(options.port === undefined ? DEFAULT_PORT : options.port);
  let server = null;
  let port = listenPort();

  function status() {
    return { running: !!server, host: HOST, port, url: `http://${HOST}:${port}/v1` };
  }

  async function start() {
    if (server) return status();
    const opts = valid();
    if (!opts.token) throw new Error('The local API server needs a token before it starts.');
    if (typeof opts.chat !== 'function') throw new Error('The local API server needs the app to answer requests.');
    const next = http.createServer((req, res) => {
      handleRequest(req, res, opts).catch((error) => {
        const statusCode = Number(error && error.status) || 500;
        if (!res.headersSent) sendJson(res, statusCode, { error: { message: String(error && error.message || error), type: statusCode === 401 ? 'authentication_error' : statusCode < 500 ? 'invalid_request_error' : 'server_error' } });
        else res.end();
      });
    });
    await new Promise((resolve, reject) => {
      next.once('error', reject);
      next.listen(listenPort(), HOST, () => resolve());
    });
    server = next;
    port = next.address().port;
    opts.log(`[Atlantis] Local API server is on ${status().url}`);
    return status();
  }

  async function stop() {
    if (!server) return;
    const current = server;
    server = null;
    await new Promise((resolve) => current.close(() => resolve()));
    port = listenPort();
  }

  return { start, stop, status };
}

module.exports = {
  create, handleRequest, validateChatRequest, estimateUsage, splitForStream, tokenMatches, requestToken, readBody,
  HOST, DEFAULT_PORT, MAX_BODY_BYTES, MAX_MESSAGES,
};

'use strict';
// Local MCP servers: a real Node child speaks newline JSON-RPC; replies match their request, and stopAll ends it.
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const mcpStdio = require('../lib/mcpStdio.cjs');
const hungChildren = [];

const ECHO = [
  'let buf = "";',
  'process.stdin.setEncoding("utf8");',
  'process.stdin.on("data", (c) => { buf += c; let i; while ((i = buf.indexOf("\\n")) >= 0) {',
  '  const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue;',
  '  const msg = JSON.parse(line);',
  '  if (msg.id === undefined) continue;',
  '  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { echoed: msg.method, params: msg.params || null } }) + "\\n");',
  '} });',
].join('\n');

(async () => {
  const mcp = mcpStdio.create();
  const server = { command: process.execPath, args: ['-e', ECHO] };

  const init = await mcp.request(server, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } });
  assert.strictEqual(init.result.echoed, 'initialize');
  assert.strictEqual(mcpStdio.serverKey(server), mcpStdio.serverKey({ ...server }));

  const noticed = await mcp.request(server, { jsonrpc: '2.0', method: 'notifications/initialized' });
  assert.deepStrictEqual(noticed, { result: null });

  const call = await mcp.request(server, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'list_notes' } });
  assert.deepStrictEqual(call.result.params, { name: 'list_notes' });
  assert.strictEqual(call.id, 2); // the child's own reply, matched by the bridge's id

  await assert.rejects(mcp.request({ command: '  ', args: [] }, { id: 1, method: 'tools/list' }), /no command/);
  await assert.rejects(mcp.request({ command: process.execPath, args: ['-e', ECHO] }, null), /empty/);

  // An error reply comes back as it is, so the app can show the server's own words.
  const errorScript = 'process.stdin.on("data", (c) => { const m = JSON.parse(String(c).trim()); process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: m.id, error: { message: "No such tool" } }) + "\\n"); });';
  const err = await mcp.request({ command: process.execPath, args: ['-e', errorScript] }, { jsonrpc: '2.0', id: 9, method: 'tools/call' });
  assert.strictEqual(err.error.message, 'No such tool');

  // A program that cannot start rejects the call cleanly instead of crashing the main process.
  const missing = await mcp.request({ command: 'atlantis-no-such-program-xyz', args: [] }, { jsonrpc: '2.0', id: 10, method: 'tools/list' })
    .then(() => null, (e) => e);
  assert.ok(missing instanceof Error && /Could not start|stopped|Could not send/.test(missing.message));

  mcp.stopAll();

  // A hung server is stopped and forgotten on timeout, so the next call starts a fresh one instead of waiting forever.
  const hung = mcpStdio.create({ timeoutMs: 250, spawnFn: (...args) => { hungChildren.push(spawn(...args)); return hungChildren.at(-1); } });
  const hangingScript = 'process.stdin.resume(); setInterval(() => {}, 1000);';
  const hangServer = { command: process.execPath, args: ['-e', hangingScript] };
  await assert.rejects(hung.request(hangServer, { jsonrpc: '2.0', id: 1, method: 'tools/list' }), /did not answer in time/);
  assert.strictEqual(hungChildren.length, 1, 'first call started one child');
  for (let i = 0; i < 20 && hungChildren[0].exitCode === null && hungChildren[0].signalCode === null; i++) await new Promise((r) => setTimeout(r, 50));
  assert.ok(hungChildren[0].exitCode !== null || hungChildren[0].signalCode !== null, 'the hung child was stopped');
  await assert.rejects(hung.request(hangServer, { jsonrpc: '2.0', id: 2, method: 'tools/list' }), /did not answer in time/);
  assert.strictEqual(hungChildren.length, 2, 'the next call started a fresh child');
  hung.stopAll();
  console.log('mcp-stdio-test: ok');
})().catch((e) => { console.error(e); process.exit(1); });

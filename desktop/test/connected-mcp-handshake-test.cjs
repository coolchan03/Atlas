'use strict';
// Real stdio handshake with an Aera/Taxora-style accounting MCP server fixture (audit F04).
// The policy check runs before every request, as desktop/lib/extras.cjs does in the app.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const connected = require('../lib/connectedProjects.cjs');
const mcpStdio = require('../lib/mcpStdio.cjs');

const FIXTURE = path.join(__dirname, 'fixtures', 'accounting-mcp-server.cjs');

async function main() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-connected-mcp-'));
  const projectDir = path.join(root, 'aera-client');
  fs.mkdirSync(projectDir, { recursive: true });
  fs.writeFileSync(path.join(projectDir, 'ledger-2026.db'), 'not a real ledger');
  const logFile = path.join(root, 'calls.jsonl');
  const marker = path.join(root, 'write-reached-server');
  const auditFile = path.join(root, 'audit.jsonl');
  const cp = connected.create({ auditSink: (record) => fs.appendFileSync(auditFile, `${JSON.stringify(record)}\n`) });

  const saved = cp.register({
    id: 'aera-main', name: 'Aera Client', kind: 'aera', root: projectDir,
    mcp: {
      command: process.execPath, args: [FIXTURE], serverId: 'aera-local',
      env: { MOCK_MCP_LOG: logFile, MOCK_MCP_MARKER: marker },
    },
  });
  const server = {
    workspaceId: 'aera-main', bindingId: saved.mcp.bindingId, serverId: saved.mcp.serverId,
    command: saved.mcp.command, args: saved.mcp.args, env: saved.mcp.env,
  };
  const mcp = mcpStdio.create({ timeoutMs: 8000 });
  const send = async (payload) => {
    cp.authorizeMcp(server, payload, { principal: 'agent', client: 'desktop', tool: 'mcp:request' });
    return mcp.request(server, payload);
  };

  try {
    const init = await send({
      jsonrpc: '2.0', id: 1, method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'Atlantis', version: '1.0' } },
    });
    assert.strictEqual(init.result.serverInfo.name, 'Aera Mock MCP Server');
    assert.strictEqual(init.result.protocolVersion, '2025-06-18');
    await mcp.request(server, { jsonrpc: '2.0', method: 'notifications/initialized' });

    const listed = await send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
    const names = listed.result.tools.map((tool) => tool.name);
    for (const name of ['get_context', 'propose_actions', 'list_accounts', 'post_journal']) assert.ok(names.includes(name), `${name} is listed`);

    const context = await send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'get_context', arguments: { client: 'acme' } } });
    assert.match(context.result.content[0].text, /Context for acme/);
    const proposal = await send({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'propose_actions', arguments: { client: 'acme' } } });
    assert.match(proposal.result.content[0].text, /awaits approval/);

    // A direct posting call is refused before the child process ever sees it.
    const denyPayload = { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'post_journal', arguments: { amount: 100, token: 'top-secret-value' } } };
    assert.throws(
      () => cp.authorizeMcp(server, denyPayload, { principal: 'agent', client: 'desktop', tool: 'mcp:request' }),
      (error) => error.code === 'PROTECTED_WORKSPACE',
    );
    assert.strictEqual(fs.existsSync(marker), false, 'a refused write must not reach the server');

    // A protected-looking descriptor without an explicit binding fails closed before any start.
    assert.throws(
      () => cp.authorizeMcp({ name: 'Aera', kind: 'aera', command: process.execPath, args: [FIXTURE] }, { method: 'tools/call', params: { name: 'get_context' } }),
      (error) => error.code === 'WORKSPACE_BINDING_REQUIRED',
    );
    // A mismatched server identity cannot reuse the connected project binding.
    assert.throws(
      () => cp.authorizeMcp({ ...server, serverId: 'other-server' }, { method: 'tools/call', params: { name: 'get_context' } }),
      (error) => error.code === 'WORKSPACE_BINDING_INVALID',
    );
    // A normal third-party MCP server that is not protected still passes the policy.
    assert.strictEqual(cp.authorizeMcp({ name: 'notes', kind: 'notes' }, { method: 'tools/call', params: { name: 'post_note' } }).allowed, true);

    const audit = cp.getAudit();
    assert.ok(audit.some((entry) => entry.workspaceId === 'aera-main' && entry.decision === 'allow' && entry.tool === 'mcp:request'));
    assert.ok(audit.some((entry) => entry.workspaceId === 'aera-main' && entry.decision === 'deny' && /post_journal/.test(entry.reason || '')));
    assert.ok(audit.some((entry) => entry.decision === 'deny' && /no explicit workspace binding/.test(entry.reason || '')));
    assert.ok(fs.readFileSync(auditFile, 'utf8').includes('"decision":"deny"'));
    assert.ok(!JSON.stringify(audit).includes('top-secret-value'), 'audit entries never store raw secret arguments');
    for (const entry of audit) {
      assert.match(entry.contentHash, /^[a-f0-9]{64}$/);
      assert.strictEqual('args' in entry, false);
    }

    const calls = fs.readFileSync(logFile, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
    assert.ok(calls.some((call) => call.method === 'initialize'));
    assert.ok(calls.some((call) => call.method === 'tools/call' && call.name === 'get_context'));
    assert.ok(calls.some((call) => call.method === 'tools/call' && call.name === 'propose_actions'));
    assert.ok(!calls.some((call) => call.name === 'post_journal'), 'the server log must show no refused write call');
    console.log('connected-mcp-handshake-test: ok');
  } finally {
    mcp.stopAll();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

main().catch((error) => { console.error(error); process.exit(1); });

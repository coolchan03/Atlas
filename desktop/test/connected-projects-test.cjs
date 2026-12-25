'use strict';
// Connected Projects (Aera/Taxora) and protected workspace enforcement, without a real accounting server.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const connected = require('../lib/connectedProjects.cjs');
const shell = require('../lib/shell.cjs');
const diskfs = require('../lib/diskfs.cjs');

function codeOf(fn) {
  try { fn(); } catch (error) { return error.code; }
  return null;
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-connected-'));
const aeraDir = path.join(root, 'aera-client');
const otherDir = path.join(root, 'other-project');
fs.mkdirSync(aeraDir, { recursive: true });
fs.mkdirSync(path.join(otherDir, 'nested'), { recursive: true });
const clientFile = path.join(aeraDir, 'ledger-2026.db');
fs.writeFileSync(clientFile, 'not a real ledger');

const cp = connected.create();
const saved = cp.register({ id: 'aera-main', name: 'Aera Client', kind: 'aera', root: aeraDir, mcp: { command: 'python', args: ['mcp_server.py'] } });
assert.strictEqual(saved.protected, true);
assert.strictEqual(saved.id, 'aera-main');
assert.deepStrictEqual(cp.list().map((p) => p.id), ['aera-main']);

// Broad tools inside, around or through traversal/symlinks to the protected workspace are denied.
for (const tool of ['run_shell', 'shell:run', 'write_file', 'read_file', 'manage_document', 'file:open', 'query_database', 'db:query']) {
  const args = tool.includes('shell') ? { command: 'dir', cwd: aeraDir, folders: [aeraDir] } : { path: path.join(aeraDir, 'ledger-2026.db') };
  const decision = cp.checkTool(tool, args, { principal: 'agent', client: 'test', secret: 'never-store-this-token' });
  assert.strictEqual(decision.allowed, false, `${tool} must be blocked`);
  assert.strictEqual(decision.code, 'PROTECTED_WORKSPACE');
}
assert.throws(() => cp.assertFileAccess(clientFile), (e) => e.code === 'PROTECTED_WORKSPACE');
assert.strictEqual(cp.checkShell({ command: 'Get-ChildItem', cwd: otherDir, folders: [otherDir] }), null);
assert.match(cp.checkShell({ command: 'npm test', cwd: aeraDir, folders: [aeraDir] }), /protected connected project/);
assert.match(cp.checkShell({ command: 'Get-Content "../aera-client/ledger-2026.db"', cwd: otherDir, folders: [otherDir] }), /protected connected project/);
assert.match(cp.checkShell({ command: `powershell -Command "Get-ChildItem '${aeraDir}'"`, cwd: otherDir, folders: [otherDir] }), /protected connected project/);
assert.match(cp.checkShell({ command: 'cd ..\\aera-client && dir', cwd: otherDir, folders: [otherDir] }), /protected connected project/);
assert.match(cp.checkShell({ command: 'sqlite3 ../aera-client/ledger-2026.db .tables', cwd: otherDir, folders: [otherDir] }), /protected connected project/);
assert.match(cp.checkShell({ command: 'dir', cwd: root, folders: [root] }), /protected connected project/, 'the parent folder cannot be used to reach it');

// Symlink escape resolves to the real protected path.
try {
  const linkDir = path.join(root, 'innocent-link');
  fs.symlinkSync(aeraDir, linkDir, process.platform === 'win32' ? 'junction' : 'dir');
  const viaLink = path.join(linkDir, 'ledger-2026.db');
  assert.strictEqual(cp.checkTool('read_file', { path: viaLink }).allowed, false);
} catch (error) {
  if (!/EPERM|EACCES/.test(String(error && error.code))) throw error;
}

// Case-variant paths are blocked on a Windows-like comparison.
const winCp = connected.create({ platform: 'win32' });
winCp.register({ id: 'taxora-main', name: 'Taxora Client', kind: 'taxora', root: aeraDir });
assert.strictEqual(winCp.checkTool('write_file', { path: path.join(aeraDir, 'LEDGER-2026.DB').replace('aera-client', 'AERA-CLIENT') }).allowed, false);

// MCP: only read and proposal calls are allowed; post/write/direct tools are refused and audited.
const allowedRead = cp.authorizeMcp({ workspaceId: 'aera-main' }, { method: 'tools/call', params: { name: 'get_context' } }, { principal: 'agent', client: 'mcp' });
assert.strictEqual(allowedRead.allowed, true);
const allowedProposal = cp.authorizeMcp({ workspaceId: 'aera-main' }, { method: 'tools/call', params: { name: 'propose_actions' } }, { principal: 'agent', client: 'mcp' });
assert.strictEqual(allowedProposal.allowed, true);
assert.throws(
  () => cp.authorizeMcp({ workspaceId: 'aera-main' }, { method: 'tools/call', params: { name: 'post_journal' } }, { principal: 'agent', client: 'mcp', args: { token: 'super-secret-value' } }),
  (e) => e.code === 'PROTECTED_WORKSPACE',
);
assert.strictEqual(cp.checkTool('mcp:request', { server: { workspaceId: 'aera-main' }, payload: { method: 'tools/call', params: { name: 'propose_line_values' } } }).allowed, true);
assert.strictEqual(cp.checkTool('mcp:request', { server: { workspaceId: 'aera-main' }, payload: { method: 'tools/call', params: { name: 'approve_and_post' } } }).allowed, false);
// An unrelated MCP server is not limited by this policy.
assert.strictEqual(cp.checkTool('mcp:request', { server: { name: 'github' }, payload: { method: 'tools/call', params: { name: 'create_issue' } } }).allowed, true);

// Explicit immutable MCP binding (F05): fuzzy names and mismatched descriptors fail closed.
const bound = cp.register({
  id: 'aera-beta', name: 'Aera Beta', kind: 'aera', root: otherDir,
  mcp: { command: 'python', args: ['beta_server.py'], serverId: 'srv-beta', endpoint: 'https://localhost:7777/mcp' },
});
assert.match(bound.mcp.bindingId, /^bind-[a-f0-9]{20}$/);
assert.strictEqual(Object.isFrozen(bound.mcp), true);
const betaServer = { bindingId: bound.mcp.bindingId, workspaceId: 'aera-beta', command: 'python', args: ['beta_server.py'], serverId: 'srv-beta', endpoint: 'https://localhost:7777/mcp' };
assert.strictEqual(cp.authorizeMcp(betaServer, { method: 'tools/call', params: { name: 'list_accounts' } }).workspaceId, 'aera-beta');
// A second workspace makes a name-only descriptor ambiguous: it must fail, never pick the first match.
assert.throws(
  () => cp.authorizeMcp({ name: 'Aera Beta', kind: 'aera' }, { method: 'tools/call', params: { name: 'list_accounts' } }),
  (e) => e.code === 'WORKSPACE_BINDING_REQUIRED',
);
assert.throws(
  () => cp.authorizeMcp({ name: 'Aera Unknown', kind: 'aera' }, { method: 'tools/call', params: { name: 'get_context' } }),
  (e) => e.code === 'WORKSPACE_BINDING_REQUIRED',
);
assert.throws(
  () => cp.authorizeMcp({ workspaceId: 'aera-missing' }, { method: 'tools/call', params: { name: 'get_context' } }),
  (e) => e.code === 'WORKSPACE_BINDING_INVALID',
);
assert.throws(
  () => cp.authorizeMcp({ workspaceId: 'aera-beta', bindingId: 'bind-wrong-id' }, { method: 'tools/call', params: { name: 'get_context' } }),
  (e) => e.code === 'WORKSPACE_BINDING_INVALID',
);
assert.throws(
  () => cp.authorizeMcp({ workspaceId: 'aera-beta', command: 'python', args: ['other.py'] }, { method: 'tools/call', params: { name: 'get_context' } }),
  (e) => e.code === 'WORKSPACE_BINDING_INVALID',
);
assert.throws(
  () => cp.authorizeMcp({ workspaceId: 'aera-beta', serverId: 'srv-other' }, { method: 'tools/call', params: { name: 'get_context' } }),
  (e) => e.code === 'WORKSPACE_BINDING_INVALID',
);
assert.throws(
  () => cp.authorizeMcp({ workspaceId: 'aera-beta', endpoint: 'https://evil.example/mcp' }, { method: 'tools/call', params: { name: 'get_context' } }),
  (e) => e.code === 'WORKSPACE_BINDING_INVALID',
);
// Nested path keys and extra shell/python shapes cannot bypass the protected workspace.
assert.strictEqual(cp.checkTool('run_python', { code: `open('${path.join(aeraDir, 'ledger-2026.db')}')` }).allowed, false);
assert.strictEqual(cp.checkTool('manage_document', { operations: [{ to: path.join(aeraDir, 'copy.db') }] }).allowed, false);
assert.strictEqual(cp.checkTool('shell:start', { command: `cp ${path.join(aeraDir, 'ledger-2026.db')} /tmp/x`, cwd: otherDir, folders: [otherDir] }).allowed, false);

// Audit records carry who/what/decision and a content hash, never raw arguments or secrets.
const audit = cp.getAudit();
assert.ok(audit.length >= 3);
for (const entry of audit) {
  assert.ok(entry.principal && entry.client && entry.tool && entry.contentHash && entry.at);
  assert.match(entry.contentHash, /^[a-f0-9]{64}$/);
  assert.ok(entry.decision === 'allow' || entry.decision === 'deny');
  assert.strictEqual('args' in entry, false);
}
assert.ok(!JSON.stringify(audit).includes('super-secret-value'), 'audit must not contain secret arguments');
assert.ok(audit.some((entry) => entry.workspaceId === 'aera-main' && entry.decision === 'deny' && entry.tool.includes('post_journal')));

// Shell module boundary and file layer use the same default policy.
connected.register({ id: 'aera-disk', name: 'Aera Disk', kind: 'aera', root: aeraDir });
try {
  const refusal = shell.refusalFor({ command: 'echo hi', cwd: aeraDir, folders: [aeraDir], enabled: true, approved: true }, 'linux');
  assert.match(String(refusal), /protected connected project/);
  assert.strictEqual(shell.refusalFor({ command: 'echo hi', cwd: otherDir, folders: [otherDir], enabled: true, approved: true }, 'linux'), null);
  const dataRoot = path.join(root, 'app-data');
  diskfs.init(dataRoot);
  diskfs.allowFolder(aeraDir);
  const virtual = diskfs.virtualFor(clientFile);
  assert.strictEqual(virtual.startsWith('/atlas'), false);
  assert.strictEqual(codeOf(() => diskfs.real(virtual)), 'PROTECTED_WORKSPACE');
  assert.strictEqual(codeOf(() => diskfs.real(clientFile)), 'PROTECTED_WORKSPACE');
} finally {
  connected.clear();
}

console.log('connected projects tests passed');

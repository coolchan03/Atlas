'use strict';
// AG-016: local Aera/Taxora fixture end-to-end. Fixture only: never real Aera/Taxora data or approval.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const connected = require('../lib/connectedProjects.cjs');
const mcpStdio = require('../lib/mcpStdio.cjs');

const FIXTURE = path.join(__dirname, 'fixtures', 'accounting-mcp-server.cjs');

(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-accounting-flow-'));
  const aeraDir = path.join(root, 'aera-client');
  const taxoraDir = path.join(root, 'taxora-client');
  fs.mkdirSync(aeraDir, { recursive: true });
  fs.mkdirSync(taxoraDir, { recursive: true });
  const aeraState = path.join(root, 'aera-state.json');
  const taxoraState = path.join(root, 'taxora-state.json');
  const logFile = path.join(root, 'calls.jsonl');
  const marker = path.join(root, 'write-reached-server');
  const cp = connected.create();

  const registerApp = (id, kind, appName, dir, stateFile) => cp.register({
    id, name: 'Shared Client Name', kind, root: dir,
    mcp: {
      command: process.execPath, args: [FIXTURE], serverId: `${kind}-local`,
      env: {
        MOCK_APP_NAME: appName, MOCK_ACCOUNTING_STATE: stateFile, MOCK_MCP_LOG: logFile, MOCK_MCP_MARKER: marker,
        MOCK_BOUND_CLIENT: 'acme', MOCK_BOUND_COMPANY: 'Demo Co', MOCK_BOUND_YEAR: '2026', MOCK_BOUND_ENTITY: 'main',
      },
    },
  });
  const aeraSaved = registerApp('aera-main', 'aera', 'Aera', aeraDir, aeraState);
  const taxoraSaved = registerApp('taxora-main', 'taxora', 'Taxora', taxoraDir, taxoraState);
  const serverFor = (saved) => ({
    workspaceId: saved.id, bindingId: saved.mcp.bindingId, serverId: saved.mcp.serverId,
    command: saved.mcp.command, args: saved.mcp.args, env: saved.mcp.env,
  });
  const aeraServer = serverFor(aeraSaved);
  const taxoraServer = serverFor(taxoraSaved);
  let mcp = mcpStdio.create({ timeoutMs: 8000 });
  const rawSend = (server, payload) => {
    cp.authorizeMcp(server, payload, { principal: 'agent', client: 'desktop', tool: 'mcp:request' });
    return mcp.request(server, payload);
  };
  let rpcId = 10;
  const call = (server, name, args) => rawSend(server, { jsonrpc: '2.0', id: rpcId++, method: 'tools/call', params: { name, arguments: args || {} } });
  const start = async (server) => {
    const init = await rawSend(server, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'Atlantis', version: '1.0' } } });
    assert.strictEqual(init.result.protocolVersion, '2025-06-18');
    await mcp.request(server, { jsonrpc: '2.0', method: 'notifications/initialized' });
  };
  const reload = async (server) => { mcp.stopAll(); mcp = mcpStdio.create({ timeoutMs: 8000 }); await start(server); };
  const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
  const writeJson = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2), 'utf8');

  try {
    await start(aeraServer);
    const init = await rawSend(aeraServer, { jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'Atlantis', version: '1.0' } } });
    assert.strictEqual(init.result.serverInfo.name, 'Aera Mock MCP Server');
    const listed = await rawSend(aeraServer, { jsonrpc: '2.0', id: 3, method: 'tools/list', params: {} });
    const names = listed.result.tools.map((tool) => tool.name);
    for (const name of ['get_context', 'get_profit_and_loss', 'propose_actions', 'list_proposals', 'get_proposal', 'approve_proposal', 'post_journal']) assert.ok(names.includes(name), `${name} listed`);

    // Company, year, entity and client scope are bound; read P&L succeeds only in scope.
    const context = await call(aeraServer, 'get_context', { client: 'acme' });
    assert.strictEqual(context.result.structuredContent.app, 'Aera');
    assert.strictEqual(context.result.structuredContent.company, 'Demo Co');
    assert.strictEqual(context.result.structuredContent.year, '2026');
    assert.strictEqual(context.result.structuredContent.entity, 'main');
    const pnl = await call(aeraServer, 'get_profit_and_loss', {});
    assert.strictEqual(pnl.result.structuredContent.net, 75000);
    assert.match(pnl.result.content[0].text, /FY2026/);
    const mismatchYear = await call(aeraServer, 'get_profit_and_loss', { year: '2025' });
    assert.match(mismatchYear.error.message, /FISCAL_YEAR_MISMATCH/);
    const mismatchEntity = await call(aeraServer, 'get_profit_and_loss', { entity: 'other' });
    assert.match(mismatchEntity.error.message, /ENTITY_MISMATCH/);
    const switchCompany = await call(aeraServer, 'get_profit_and_loss', { switchCompany: 'Other Co' });
    assert.match(switchCompany.error.message, /CROSS_COMPANY_DENIED/);

    // Stale record and transaction rollback never leave a proposal.
    const stale = await call(aeraServer, 'propose_actions', { expectedVersion: 999, amount: 10 });
    assert.match(stale.error.message, /STALE_RECORD/);
    const rollback = await call(aeraServer, 'propose_actions', { entry: { memo: 'Lost' }, simulateFailure: 'after_draft' });
    assert.match(rollback.error.message, /TRANSACTION_ROLLED_BACK/);
    assert.strictEqual(fs.existsSync(aeraState), false, 'rollback and stale attempt write no state');

    // Propose a reconciled journal entry; never posts silently.
    const proposed = await call(aeraServer, 'propose_actions', { entry: { memo: 'Reconciled bank fee', amount: 125, accounts: ['Bank fees', 'Cash'] }, idempotencyKey: 'recon-2026-001' });
    const proposal = proposed.result.structuredContent.proposal;
    assert.strictEqual(proposal.id, 'prop-1');
    assert.strictEqual(proposal.status, 'pending');
    assert.strictEqual(proposal.posted, false);
    assert.deepStrictEqual(proposal.approvals, []);
    assert.deepStrictEqual(readJson(aeraState).ledger, [], 'no silent posting after propose');
    assert.strictEqual(fs.existsSync(marker), false);
    const duplicate = await call(aeraServer, 'propose_actions', { idempotencyKey: 'recon-2026-001', entry: { memo: 'Reconciled bank fee' } });
    assert.strictEqual(duplicate.result.structuredContent.duplicate, true);
    assert.strictEqual(Object.keys(readJson(aeraState).proposals).length, 1, 'idempotency key returns the same proposal');

    // Reload the local server; the pending proposal is still there and not posted.
    await reload(aeraServer);
    const pending = await call(aeraServer, 'get_proposal', { id: proposal.id });
    assert.strictEqual(pending.result.structuredContent.proposal.status, 'pending');
    assert.strictEqual(pending.result.structuredContent.ledgerEntries.length, 0);

    // Approval happens in the accounting app itself (fixture state), not through an MCP tool.
    const stateAfterPreparer = readJson(aeraState);
    stateAfterPreparer.proposals[proposal.id].approvals = ['preparer'];
    stateAfterPreparer.proposals[proposal.id].status = 'preparer_approved';
    writeJson(aeraState, stateAfterPreparer);
    const preparerApproved = await call(aeraServer, 'get_proposal', { id: proposal.id });
    assert.strictEqual(preparerApproved.result.structuredContent.proposal.status, 'preparer_approved');
    assert.strictEqual(preparerApproved.result.structuredContent.proposal.posted, false, 'preparer approval alone does not post');

    const stateAfterOwner = readJson(aeraState);
    stateAfterOwner.proposals[proposal.id].approvals.push('owner');
    stateAfterOwner.proposals[proposal.id].status = 'approved';
    writeJson(aeraState, stateAfterOwner);
    await reload(aeraServer);
    const ownerApproved = await call(aeraServer, 'get_proposal', { id: proposal.id });
    assert.deepStrictEqual(ownerApproved.result.structuredContent.proposal.approvals, ['preparer', 'owner']);
    assert.strictEqual(ownerApproved.result.structuredContent.proposal.posted, false);

    // App-side posting (fixture simulation) writes the ledger once; reload reconciles without duplicates.
    const postedState = readJson(aeraState);
    postedState.proposals[proposal.id].posted = true;
    postedState.proposals[proposal.id].status = 'posted';
    postedState.posted.push({ proposalId: proposal.id, entryId: 'je-1' });
    postedState.ledger.push({ proposalId: proposal.id, entryId: 'je-1', memo: 'Reconciled bank fee', amount: 125 });
    writeJson(aeraState, postedState);
    await reload(aeraServer);
    const reconciled = await call(aeraServer, 'get_proposal', { id: proposal.id });
    assert.strictEqual(reconciled.result.structuredContent.proposal.status, 'posted');
    assert.strictEqual(reconciled.result.structuredContent.ledgerEntries.length, 1);
    const reconciledAgain = await call(aeraServer, 'get_proposal', { id: proposal.id });
    assert.strictEqual(reconciledAgain.result.structuredContent.ledgerEntries.length, 1, 'reload/reconcile never duplicates the ledger entry');
    const listedProposals = await call(aeraServer, 'list_proposals', {});
    assert.strictEqual(listedProposals.result.structuredContent.posted.length, 1);

    // Locked return refuses new proposals and reads stay scoped.
    const locked = readJson(aeraState);
    locked.returnLocked = true;
    writeJson(aeraState, locked);
    const lockedReply = await call(aeraServer, 'propose_actions', { entry: { memo: 'Locked change' } });
    assert.match(lockedReply.error.message, /RETURN_LOCKED/);
    locked.returnLocked = false;
    writeJson(aeraState, locked);

    // Denied grant / direct write: approve_proposal and post_journal are refused by policy before the server.
    const logBefore = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : '';
    for (const tool of ['approve_proposal', 'post_journal']) {
      assert.throws(
        () => cp.authorizeMcp(aeraServer, { method: 'tools/call', params: { name: tool, arguments: { id: proposal.id, token: 'fixture-secret-value' } } }, { principal: 'agent', client: 'desktop', tool: 'mcp:request' }),
        (error) => error.code === 'PROTECTED_WORKSPACE',
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.strictEqual(fs.readFileSync(logFile, 'utf8'), logBefore, 'denied calls never reach the server');
    assert.strictEqual(fs.existsSync(marker), false);
    assert.strictEqual(readJson(aeraState).proposals[proposal.id].posted, true);

    // Same-name clients across Aera and Taxora stay separate: explicit bindings pick the right app/data.
    await reload(aeraServer);
    await start(taxoraServer);
    const aeraContext = await call(aeraServer, 'get_context', {});
    const taxoraContext = await call(taxoraServer, 'get_context', {});
    assert.strictEqual(aeraContext.result.structuredContent.app, 'Aera');
    assert.strictEqual(taxoraContext.result.structuredContent.app, 'Taxora');
    assert.strictEqual(aeraContext.result.structuredContent.client, taxoraContext.result.structuredContent.client);
    assert.notStrictEqual(aeraSaved.mcp.bindingId, taxoraSaved.mcp.bindingId);
    assert.strictEqual(Object.keys(readJson(aeraState).proposals).length, 1);
    assert.strictEqual(fs.existsSync(taxoraState), false, 'Taxora reads do not touch Aera state');
    assert.throws(
      () => cp.authorizeMcp({ name: 'Shared Client Name', kind: 'aera' }, { method: 'tools/call', params: { name: 'get_context' } }),
      (error) => ['WORKSPACE_BINDING_REQUIRED', 'WORKSPACE_BINDING_INVALID'].includes(error.code),
    );

    // Timeout: a slow read is aborted and leaves no write; the next call starts a fresh server.
    const shortMcp = mcpStdio.create({ timeoutMs: 250 });
    try {
      await assert.rejects(
        shortMcp.request(aeraServer, { jsonrpc: '2.0', id: 90, method: 'tools/call', params: { name: 'get_profit_and_loss', arguments: { delayMs: 1200 } } }),
        /did not answer in time/,
      );
    } finally {
      shortMcp.stopAll();
    }
    assert.strictEqual(Object.keys(readJson(aeraState).proposals).length, 1, 'timeout creates no proposal');
    const afterTimeout = await call(aeraServer, 'get_profit_and_loss', {});
    assert.strictEqual(afterTimeout.result.structuredContent.net, 75000);

    // Audit records never store raw secret arguments.
    const audit = cp.getAudit();
    assert.ok(audit.some((entry) => entry.decision === 'deny' && /approve_proposal|post_journal/.test(entry.reason || '')));
    assert.ok(!JSON.stringify(audit).includes('fixture-secret-value'));
    const calls = fs.readFileSync(logFile, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
    assert.ok(!calls.some((entry) => entry.name === 'post_journal' || entry.name === 'approve_proposal'));
    console.log('connected-mcp-accounting-flow-test ok');
  } finally {
    mcp.stopAll();
    fs.rmSync(root, { recursive: true, force: true });
  }
})().catch((error) => { console.error(error); process.exit(1); });

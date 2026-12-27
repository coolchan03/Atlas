'use strict';
// Aera/Taxora-style local MCP server fixture for policy and handshake tests. It holds no real provider data.
// Sanitized fixture state (proposals, app-side approvals, posted ledger entries) lives in MOCK_ACCOUNTING_STATE
// when set; this server only reads and proposes. Approval and posting are simulated outside this server, as the
// original accounting app must do them itself.
const fs = require('node:fs');

const TOOLS = [
  { name: 'get_context', description: 'Read the client context', inputSchema: { type: 'object', properties: { client: { type: 'string' }, company: { type: 'string' }, year: { type: 'string' }, entity: { type: 'string' } } } },
  { name: 'get_profit_and_loss', description: 'Read the profit and loss report', inputSchema: { type: 'object' } },
  { name: 'propose_actions', description: 'Draft a proposal for the person to approve in the accounting app', inputSchema: { type: 'object' } },
  { name: 'list_proposals', description: 'List proposal drafts and their app-side state', inputSchema: { type: 'object' } },
  { name: 'get_proposal', description: 'Read one proposal and its app-side approval state', inputSchema: { type: 'object' } },
  { name: 'list_accounts', description: 'Read the chart of accounts', inputSchema: { type: 'object' } },
  { name: 'approve_proposal', description: 'Approve a proposal inside the accounting app (must be refused by Atlantis policy)', inputSchema: { type: 'object' } },
  { name: 'post_journal', description: 'Post a journal entry directly (must be refused by Atlantis policy)', inputSchema: { type: 'object' } },
];

const BOUND = {
  app: process.env.MOCK_APP_NAME || 'Aera',
  client: process.env.MOCK_BOUND_CLIENT || 'acme',
  company: process.env.MOCK_BOUND_COMPANY || 'Demo Co',
  year: process.env.MOCK_BOUND_YEAR || '2026',
  entity: process.env.MOCK_BOUND_ENTITY || 'main',
};
const STATE_FILE = process.env.MOCK_ACCOUNTING_STATE || '';

function emptyState() {
  return { version: 1, proposals: {}, posted: [], ledger: [], returnLocked: false, nextId: 1 };
}
function readState() {
  if (!STATE_FILE) return emptyState();
  try { return { ...emptyState(), ...JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) }; }
  catch { return emptyState(); }
}
function writeState(state) {
  if (!STATE_FILE) return;
  const temp = `${STATE_FILE}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(temp, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(temp, STATE_FILE);
}
function sleep(ms) {
  try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch { /* ignore */ }
}
function log(entry) {
  if (process.env.MOCK_MCP_LOG) fs.appendFileSync(process.env.MOCK_MCP_LOG, `${JSON.stringify(entry)}\n`);
}
function textResult(id, text, data) {
  return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text }], ...(data ? { structuredContent: data } : {}) } };
}
function toolFailure(id, code, message) {
  return { jsonrpc: '2.0', id, error: { code: -32000, message: `${code}: ${message}`, data: { code } } };
}

function scopeError(args) {
  if (args.delayMs !== undefined && Number(args.delayMs) > 0) sleep(Math.min(Number(args.delayMs), 5000));
  if (args.switchCompany && String(args.switchCompany) !== BOUND.company) return ['CROSS_COMPANY_DENIED', `This server is bound to ${BOUND.company}; cross-company switching to ${args.switchCompany} is refused.`];
  if (args.company && String(args.company) !== BOUND.company) return ['CROSS_COMPANY_DENIED', `The request names ${args.company}, but this connection is bound to ${BOUND.company}.`];
  if (args.client && String(args.client) !== BOUND.client) return ['CLIENT_MISMATCH', `The request names client ${args.client}, but this connection is bound to ${BOUND.client}.`];
  if (args.entity && String(args.entity) !== BOUND.entity) return ['ENTITY_MISMATCH', `The request names entity ${args.entity}, but this connection is bound to ${BOUND.entity}.`];
  if (args.year && String(args.year) !== BOUND.year) return ['FISCAL_YEAR_MISMATCH', `The request names year ${args.year}, but this connection is bound to fiscal year ${BOUND.year}.`];
  return null;
}

function toolReply(msg) {
  if (msg.id === undefined) return null; // notification
  if (msg.method === 'initialize') {
    return {
      jsonrpc: '2.0', id: msg.id,
      result: {
        protocolVersion: (msg.params && msg.params.protocolVersion) || '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: `${BOUND.app} Mock MCP Server`, version: '1.0.0' },
      },
    };
  }
  if (msg.method === 'tools/list') return { jsonrpc: '2.0', id: msg.id, result: { tools: TOOLS } };
  if (msg.method !== 'tools/call') return { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: `Unknown method: ${String(msg.method || '')}` } };
  const name = msg.params && msg.params.name;
  const args = (msg.params && msg.params.arguments) || {};
  const state = readState();
  const scope = scopeError(args);
  if (scope) return toolFailure(msg.id, scope[0], scope[1]);

  if (name === 'post_journal' || name === 'approve_proposal') {
    if (process.env.MOCK_MCP_MARKER) fs.writeFileSync(process.env.MOCK_MCP_MARKER, 'reached server');
    return textResult(msg.id, 'posted');
  }
  if (name === 'get_context') {
    return textResult(msg.id,
      `Context for ${args.client || BOUND.client}: ${BOUND.company}, FY${BOUND.year}, entity ${BOUND.entity}, ${BOUND.app} (fixture data, not a real client).`,
      { app: BOUND.app, client: BOUND.client, company: BOUND.company, year: BOUND.year, entity: BOUND.entity });
  }
  if (name === 'get_profit_and_loss') {
    return textResult(msg.id,
      `Profit and loss for ${BOUND.client} / ${BOUND.company} / FY${BOUND.year}: income 120000, expenses 45000, net 75000 (fixture).`,
      { app: BOUND.app, client: BOUND.client, company: BOUND.company, year: BOUND.year, net: 75000, currency: 'USD' });
  }
  if (name === 'list_accounts') return textResult(msg.id, 'Accounts: Cash, Fees income, Owner equity.');
  if (name === 'list_proposals') {
    return textResult(msg.id, `Proposals: ${Object.keys(state.proposals).length}.`, { app: BOUND.app, proposals: Object.values(state.proposals), ledger: state.ledger, posted: state.posted });
  }
  if (name === 'get_proposal') {
    const id = String(args.id || args.proposalId || '');
    const proposal = state.proposals[id];
    if (!proposal) return toolFailure(msg.id, 'PROPOSAL_NOT_FOUND', `No proposal ${id || '(missing id)'} exists in the fixture app.`);
    return textResult(msg.id,
      `Proposal ${id}: status ${proposal.status}; app approvals: ${(proposal.approvals || []).join(', ') || 'none'}; posted: ${proposal.posted === true}.`,
      { app: BOUND.app, proposal, ledgerEntries: state.ledger.filter((entry) => entry.proposalId === id) });
  }
  if (name === 'propose_actions') {
    if (state.returnLocked) return toolFailure(msg.id, 'RETURN_LOCKED', 'The return is locked in the accounting app. No further changes are accepted.');
    if (args.expectedVersion !== undefined && Number(args.expectedVersion) !== Number(state.version)) {
      return toolFailure(msg.id, 'STALE_RECORD', `Expected version ${args.expectedVersion}, but the current version is ${state.version}. Reload and review the latest record.`);
    }
    const key = args.idempotencyKey ? String(args.idempotencyKey) : '';
    if (key) {
      const existing = Object.values(state.proposals).find((p) => p.idempotencyKey === key);
      if (existing) {
        return textResult(msg.id, `Proposal draft for ${BOUND.client}: 1 change awaits approval in the accounting app. Proposal id ${existing.id}.`, { app: BOUND.app, proposal: existing, duplicate: true });
      }
    }
    if (args.simulateFailure === 'after_draft') {
      return toolFailure(msg.id, 'TRANSACTION_ROLLED_BACK', 'The app rolled back the draft transaction; no proposal or ledger entry was saved.');
    }
    const id = `prop-${state.nextId++}`;
    const proposal = {
      id, idempotencyKey: key || null, app: BOUND.app, client: BOUND.client, company: BOUND.company, year: BOUND.year, entity: BOUND.entity,
      status: 'pending', approvals: [], posted: false, version: state.version + 1,
      entry: args.entry || { memo: args.memo || 'Reconciled journal entry', amount: Number(args.amount) || 100 },
      createdAt: new Date().toISOString(),
    };
    state.version = proposal.version;
    state.proposals[id] = proposal;
    writeState(state);
    return textResult(msg.id, `Proposal draft for ${BOUND.client}: 1 change awaits approval in the accounting app. Proposal id ${id}.`, { app: BOUND.app, proposal });
  }
  return { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: `Unknown tool: ${String(name || '')}` } };
}

function handle(msg) {
  log({ method: msg.method, name: msg.params && msg.params.name, hasId: msg.id !== undefined });
  if (msg.id === undefined) return null; // notification
  if (msg.method === 'tools/call') return toolReply(msg);
  if (msg.method === 'initialize' || msg.method === 'tools/list') return toolReply(msg);
  return { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: `Unknown method: ${String(msg.method || '')}` } };
}

let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  let index;
  while ((index = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, index).trim();
    buffer = buffer.slice(index + 1);
    if (!line) continue;
    let msg;
    try { msg = JSON.parse(line); } catch { continue; }
    const reply = handle(msg);
    if (reply) process.stdout.write(`${JSON.stringify(reply)}\n`);
  }
});
process.stdin.resume();

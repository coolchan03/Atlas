#!/usr/bin/env node
'use strict';
/**
 * ACP agent for Atlantis. An editor starts this script, then speaks Agent Client Protocol over stdin/stdout.
 *
 * Environment:
 *   ATLAS_API_URL    address of the local Atlantis API (default http://127.0.0.1:8787/v1)
 *   ATLAS_API_TOKEN  the token shown in Atlantis (Settings > Advanced > Local API) (required)
 *   ATLAS_MODEL      optional model id; the active model is used when empty
 *
 * Example editor config: command `node desktop/scripts/acp-agent.cjs`.
 */
const readline = require('node:readline');
const { create } = require('../lib/acpAgent.cjs');

const apiUrl = String(process.env.ATLAS_API_URL || 'http://127.0.0.1:8787/v1').replace(/\/+$/, '');
const token = String(process.env.ATLAS_API_TOKEN || '');

async function chatToAtlas({ text, cwd, signal }) {
  if (!token) throw new Error('Set ATLAS_API_TOKEN to the token shown in Atlantis under Settings > Advanced > Local API, then start the agent again.');
  const system = cwd ? `You are working in the folder ${cwd}.` : '';
  const messages = [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content: text }];
  const body = { messages, stream: false, ...(process.env.ATLAS_MODEL ? { model: process.env.ATLAS_MODEL } : {}) };
  const res = await fetch(`${apiUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
    signal,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error((data && data.error && data.error.message) || `Atlantis answered HTTP ${res.status}.`);
  return (data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '';
}

function writeLine(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

const agent = create({ send: writeLine, chat: chatToAtlas });
const lines = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
lines.on('line', (line) => {
  const text = line.trim();
  if (!text) return;
  let message;
  try { message = JSON.parse(text); } catch {
    writeLine({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Invalid JSON.' } });
    return;
  }
  void agent.handle(message);
});
lines.on('close', () => process.exit(0));

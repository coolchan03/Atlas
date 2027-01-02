/**
 * Runs every request in requests.txt through the real tool selector and the real approval gate. It proves that the tools
 * a request needs are offered to the model, and that the later steps of a connected job are not refused after the first
 * step read outside text. It does not prove a model picks them or that the device action works.
 */
import fs from 'node:fs';
import path from 'node:path';

jest.mock('../../src/services/tools/toolApprovalRequests', () => ({ askForToolApproval: async () => true }));

interface Request { say: string; tools: string[]; mode?: string }

const requests: Request[] = (() => {
  let head: { tools: string[]; mode?: string } = { tools: [] };
  const out: Request[] = [];
  for (const line of fs.readFileSync(path.join(__dirname, 'requests.txt'), 'utf8').split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    if (line.startsWith('@')) {
      const [tools, mode] = line.slice(1).trim().split(/\s+/);
      head = { tools: tools.split('+'), mode };
    } else out.push({ say: line.trim(), ...head });
  }
  return out;
})();

const offered = (request: Request): string[] => {
  const { relevantTools } = require('../../src/services/tools/relevantTools');
  const { AGENT_MODE_TOOL_IDS } = require('../../src/services/tools/chatTools');
  return relevantTools(request.say, request.tools, {
    forceKeep: request.mode === 'agent' ? AGENT_MODE_TOOL_IDS : [],
    codingChat: request.mode === 'coding',
    chatHasAttachments: request.mode === 'attach',
    projectHasDocs: request.mode === 'docs',
  });
};

it('has at least 500 requests and names only real tools', () => {
  const { AVAILABLE_TOOLS } = require('../../src/services/tools/registry');
  const known = new Set(AVAILABLE_TOOLS.map((t: { id: string }) => t.id));
  expect(requests.length).toBeGreaterThanOrEqual(500);
  expect([...new Set(requests.flatMap((r) => r.tools))].filter((t) => !known.has(t))).toEqual([]);
});

it('offers the model every tool a request needs', () => {
  const missed = requests.flatMap((r) => {
    const have = offered(r);
    const lost = r.tools.filter((t) => !have.includes(t));
    return lost.length ? [`${r.say}  ->  ${lost.join(', ')}`] : [];
  });
  expect(missed).toEqual([]);
});

it('does not refuse a later step after the first one read outside text', async () => {
  const { runGatedTool } = require('../../src/services/tools/toolGate');
  const { markFetchedText } = require('../../src/services/tools/fetchedText');
  const refused: string[] = [];
  let chat = 0;
  for (const r of requests.filter((x) => x.tools.length > 1)) {
    for (const name of r.tools.slice(1)) {
      chat += 1;
      const chatId = `scenario-${chat}`;
      markFetchedText(chatId);
      let ran = false;
      const result = await runGatedTool({ id: `c${chat}`, name, arguments: {}, context: { userMessage: r.say } }, chatId,
        async () => { ran = true; return { name, content: 'ok', durationMs: 0 }; });
      if (!ran && /did not ask for this action/.test(result.error ?? '')) refused.push(`${r.say}  ->  ${name}`);
    }
  }
  expect(refused).toEqual([]);
});

it('still refuses to act on outside text when the person only asked to read it', async () => {
  const { runGatedTool } = require('../../src/services/tools/toolGate');
  const { markFetchedText } = require('../../src/services/tools/fetchedText');
  const ran: string[] = [];
  let chat = 0;
  for (const say of ['Summarize this page for me', 'What does it say', 'Tell me the main points of that article']) {
    for (const name of ['draft_message', 'add_calendar_event', 'schedule_task', 'people_crm', 'run_shell', 'browse_fill', 'github_publish', 'write_file']) {
      chat += 1;
      const chatId = `injected-${chat}`;
      markFetchedText(chatId);
      await runGatedTool({ id: `i${chat}`, name, arguments: {}, context: { userMessage: say } }, chatId,
        async () => { ran.push(`${say} -> ${name}`); return { name, content: 'ok', durationMs: 0 }; });
    }
  }
  expect(ran).toEqual([]);
});

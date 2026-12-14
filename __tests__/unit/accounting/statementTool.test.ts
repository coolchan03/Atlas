import { convertStatementText, runStatementTool } from '../../../src/accounting/statementTool';
import { useChatStore } from '../../../src/stores/chatStore';

const written: Array<{ path: string; content: string }> = [];
jest.mock('../../../src/atlasTools/deviceTools', () => ({
  writeFile: jest.fn(async (path: string, content: string) => { written.push({ path, content }); return `Saved ${path}.`; }),
}));

const STATEMENT = [
  'Acme Bank statement December 2026',
  'Beginning balance $1,000.00',
  '12/02/2026 PAYROLL ACME INC 2,500.00',
  '12/03/2026 GROCERY MART -85.20',
  '12/05/2026 COFFEE, THE SHOP -4.80',
  'Ending balance $3,410.00',
].join('\n');

beforeEach(() => { written.length = 0; useChatStore.setState({ conversations: [], activeConversationId: null }); });

test('every transaction is read, the CSV quotes a comma, and the total matches the bank', () => {
  const r = convertStatementText(STATEMENT, 2026);
  expect(r.parsed.rows).toHaveLength(3);
  expect(r.ok).toBe(true);
  expect(r.csv).toContain('"COFFEE, THE SHOP"');
});

test('the tool reads the newest attached document of the open chat and saves the CSV', async () => {
  const id = useChatStore.getState().createConversation('m');
  useChatStore.getState().setActiveConversation(id);
  useChatStore.getState().addMessage(id, { role: 'user', content: 'convert this', attachments: [{ id: 'a1', type: 'document', uri: 'file:///s.pdf', fileName: 'dec.pdf', textContent: STATEMENT }] });
  const reply = await runStatementTool({ year: '2026' });
  expect(reply).toMatch(/Read 3 transactions from "dec\.pdf"/);
  expect(reply).toMatch(/add up to the closing balance/);
  expect(written[0].path).toBe('Statements/dec.csv');
  expect(written[0].content.split('\n')[0]).toBe('Date,Description,Amount,Type,Category');
});

test('a scanned PDF with no text and a chat with nothing attached each say what to do', async () => {
  expect(await runStatementTool({})).toMatch(/No statement is attached/);
  const id = useChatStore.getState().createConversation('m');
  useChatStore.getState().setActiveConversation(id);
  useChatStore.getState().addMessage(id, { role: 'user', content: 'x', attachments: [{ id: 'a1', type: 'document', uri: 'file:///s.pdf', fileName: 'scan.pdf', textContent: '' }] });
  expect(await runStatementTool({})).toMatch(/probably a scan/);
});

test('a statement whose total does not match the bank says so instead of reporting success', async () => {
  const bad = STATEMENT.replace('3,410.00', '3,500.00');
  const r = convertStatementText(bad, 2026);
  expect(r.ok).toBe(false);
  expect(r.problems.join(' ')).toMatch(/Opening balance/);
});

test('a statement cut short to fit the chat is read again in full from its file', async () => {
  const many = Array.from({ length: 300 }, (_, i) => `12/${String(i % 28 + 1).padStart(2, '0')}/2026 SHOP ${i} -1.00`);
  const full = ['Beginning balance $1,000.00', ...many, 'Ending balance $700.00'].join('\n');
  const cut = `${full.slice(0, 2000)}\n\n... [Content truncated due to length]`;
  const { documentService } = require('../../../src/services/documentService');
  const read = jest.spyOn(documentService, 'textFromPicked').mockResolvedValue(full);
  const id = useChatStore.getState().createConversation('m');
  useChatStore.getState().setActiveConversation(id);
  useChatStore.getState().addMessage(id, { role: 'user', content: 'convert', attachments: [{ id: 'a1', type: 'document', uri: 'file:///long.pdf', fileName: 'long.pdf', textContent: cut }] });
  const reply = await runStatementTool({});
  expect(read).toHaveBeenCalledWith('file:///long.pdf', 'long.pdf', expect.any(Number));
  expect(reply).toMatch(/Read 300 transactions/);
  expect(reply).toMatch(/add up to the closing balance/);
  read.mockRestore();
});

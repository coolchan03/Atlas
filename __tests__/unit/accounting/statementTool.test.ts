import { convertStatementText, runStatementTool, statementCsvForChat } from '../../../src/accounting/statementTool';
import { useChatStore } from '../../../src/stores/chatStore';
import { emptyRules } from '../../../src/accounting/bankStatements/classify';
import { processStatement } from '../../../src/accounting/bankStatements/processStatement';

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
const withLocalPdf = async (_uri: string, name: string, work: (path: string) => Promise<unknown>) => work(`/local/${name}`);

beforeEach(() => { written.length = 0; useChatStore.setState({ conversations: [], activeConversationId: null }); });
afterEach(() => { jest.restoreAllMocks(); });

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
  const { documentService } = require('../../../src/services/documentService');
  const expected = processStatement({ fileName: 'dec.pdf', pages: [{ source: 'text', text: STATEMENT }] }, emptyRules(), { year: 2026 });
  jest.spyOn(documentService, 'withLocalCopy').mockImplementation(withLocalPdf as typeof documentService.withLocalCopy);
  jest.spyOn(require('../../../src/accounting/bankStatements/readOnDevice'), 'readStatementOnDevice').mockResolvedValue(expected);
  const reply = await runStatementTool({ year: '2026' }, id);
  expect(reply).toMatch(/Read 3 transactions from "dec\.pdf"/);
  expect(reply).toMatch(/Ties out:/);
  expect(reply).toContain('| Date | Full bank description | Vendor/customer (guess) | Account/category (guess) | Amount |');
  expect(written[0].path).toBe('Statements/dec.csv');
  expect(written[0].content.split('\n')[0]).toBe('Date (MM/DD/YYYY),Full bank description,Vendor/customer (guess),Account/category (guess),Amount');
  expect(written[0].content).toContain('12/02/2026');
});

test('the tool reads attachments from the originating chat if the person has switched chats mid-generation', async () => {
  const originId = useChatStore.getState().createConversation('m', 'Origin');
  useChatStore.getState().addMessage(originId, { role: 'user', content: 'convert origin', attachments: [{ id: 'origin-file', type: 'document', uri: 'file:///origin.pdf', fileName: 'origin.pdf', textContent: STATEMENT }] });
  const visibleId = useChatStore.getState().createConversation('m', 'Currently open');
  useChatStore.getState().addMessage(visibleId, { role: 'user', content: 'other statement', attachments: [{ id: 'visible-file', type: 'document', uri: 'file:///visible.pdf', fileName: 'visible.pdf', textContent: STATEMENT }] });
  useChatStore.getState().setActiveConversation(visibleId);
  const { documentService } = require('../../../src/services/documentService');
  const expected = processStatement({ fileName: 'origin.pdf', pages: [{ source: 'text', text: STATEMENT }] }, emptyRules(), { year: 2026 });
  const copy = jest.spyOn(documentService, 'withLocalCopy').mockImplementation(withLocalPdf as typeof documentService.withLocalCopy);
  jest.spyOn(require('../../../src/accounting/bankStatements/readOnDevice'), 'readStatementOnDevice').mockResolvedValue(expected);

  const reply = await runStatementTool({ year: '2026' }, originId);

  expect(copy).toHaveBeenCalledWith('file:///origin.pdf', 'origin.pdf', expect.any(Function));
  expect(reply).toContain('Read 3 transactions from "origin.pdf"');
  copy.mockRestore();
});

test('the tool does not borrow an active chat attachment when it has no conversation scope', async () => {
  const id = useChatStore.getState().createConversation('m', 'Visible chat');
  useChatStore.getState().setActiveConversation(id);
  useChatStore.getState().addMessage(id, { role: 'user', content: 'statement', attachments: [{ id: 'visible-file', type: 'document', uri: 'file:///visible.pdf', fileName: 'visible.pdf', textContent: STATEMENT }] });

  expect(await runStatementTool({})).toMatch(/No statement is attached/);
});

test('a mixed selectable and scanned PDF uses the page reader even when it has selectable text', async () => {
  const id = useChatStore.getState().createConversation('m');
  useChatStore.getState().setActiveConversation(id);
  useChatStore.getState().addMessage(id, { role: 'user', content: 'convert this', attachments: [{ id: 'a1', type: 'document', uri: 'file:///s.pdf', fileName: 'dec.pdf', textContent: STATEMENT }] });
  const { documentService } = require('../../../src/services/documentService');
  const expected = processStatement({ fileName: 'dec.pdf', pages: [{ source: 'text', text: STATEMENT }] }, emptyRules(), { year: 2026 });
  const copy = jest.spyOn(documentService, 'withLocalCopy').mockImplementation(withLocalPdf as typeof documentService.withLocalCopy);
  const reader = jest.spyOn(require('../../../src/accounting/bankStatements/readOnDevice'), 'readStatementOnDevice').mockResolvedValue(expected);
  await runStatementTool({ year: '2026' }, id);
  expect(copy).toHaveBeenCalledWith('file:///s.pdf', 'dec.pdf', expect.any(Function));
  expect(reader).toHaveBeenCalledWith({ name: 'dec.pdf', path: '/local/dec.pdf' }, { year: 2026 });
  copy.mockRestore();
  reader.mockRestore();
});

test('a scanned PDF with no text and a chat with nothing attached each say what to do', async () => {
  expect(await runStatementTool({})).toMatch(/No statement is attached/);
  const id = useChatStore.getState().createConversation('m');
  useChatStore.getState().setActiveConversation(id);
  useChatStore.getState().addMessage(id, { role: 'user', content: 'x', attachments: [{ id: 'a1', type: 'document', uri: 'file:///s.pdf', fileName: 'scan.pdf', textContent: '' }] });
  expect(await runStatementTool({}, id)).toMatch(/Could not read/);
});

test('chat CSV has the requested columns, signed amounts, and quoted full descriptions', () => {
  const result = processStatement({ fileName: 'march-2026.txt', pages: [{ source: 'text', text: [
    'Beginning balance $100.00', '03/02/2026 PAYROLL ACME INC 250.00', '03/03/2026 COFFEE, THE SHOP -4.80', 'Ending balance $345.20',
  ].join('\n') }] }, emptyRules(), { year: 2026 });
  const csv = statementCsvForChat(result);
  expect(csv.split('\n')[0]).toBe('Date (MM/DD/YYYY),Full bank description,Vendor/customer (guess),Account/category (guess),Amount');
  expect(csv).toContain('03/02/2026');
  expect(csv).toContain('"COFFEE, THE SHOP"');
  expect(csv).toContain('-4.80');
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
  const expected = processStatement({ fileName: 'long.pdf', pages: [{ source: 'text', text: full }] }, emptyRules(), { year: 2026 });
  const copy = jest.spyOn(documentService, 'withLocalCopy').mockImplementation(withLocalPdf as typeof documentService.withLocalCopy);
  const read = jest.spyOn(require('../../../src/accounting/bankStatements/readOnDevice'), 'readStatementOnDevice').mockResolvedValue(expected);
  const id = useChatStore.getState().createConversation('m');
  useChatStore.getState().setActiveConversation(id);
  useChatStore.getState().addMessage(id, { role: 'user', content: 'convert', attachments: [{ id: 'a1', type: 'document', uri: 'file:///long.pdf', fileName: 'long.pdf', textContent: cut }] });
  const reply = await runStatementTool({}, id);
  expect(copy).toHaveBeenCalledWith('file:///long.pdf', 'long.pdf', expect.any(Function));
  expect(read).toHaveBeenCalledWith({ name: 'long.pdf', path: '/local/long.pdf' }, { year: new Date().getFullYear() });
  expect(reply).toMatch(/Read 300 transactions/);
  expect(reply).toMatch(/Ties out:/);
  copy.mockRestore();
  read.mockRestore();
});

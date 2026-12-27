import { readStatementFile, type PageReaders } from '../../../src/accounting/bankStatements/statementFile';
import { processStatement } from '../../../src/accounting/bankStatements/processStatement';
import { emptyRules } from '../../../src/accounting/bankStatements/classify';
import {
  formatStatementEvidence, formatStatementStages, getLastStatementRunLog, statementChecksum, statementEvidence, statementEvidenceJson,
} from '../../../src/accounting/bankStatements/statementAudit';
import { runStatementTool } from '../../../src/accounting/statementTool';
import { useChatStore } from '../../../src/stores/chatStore';

jest.mock('../../../src/atlasTools/deviceTools', () => ({
  writeFile: jest.fn(async (path: string) => `Saved ${path}.`),
}));

const STATEMENT = [
  'Acme Bank statement December 2026',
  'Beginning balance $1,000.00',
  '12/02/2026 PAYROLL ACME INC 2,500.00',
  '12/03/2026 GROCERY MART -85.20',
  '12/05/2026 COFFEE, THE SHOP -4.80',
  'Ending balance $3,410.00',
].join('\n');

const readers = (over: Partial<PageReaders> = {}): PageReaders => ({
  pageCount: async () => 1,
  pageText: async () => '',
  renderPage: async () => '/cache/page.png',
  ocr: async () => [{ text: 'Beginning balance 10.00 05/01 SHOP 1.00 DR Ending balance 9.00', left: 0, top: 0, width: 500, height: 12 }],
  ...over,
});

describe('statement PDF reads survive first-use failures', () => {
  it('reports a clear error when the PDF cannot be opened', async () => {
    const broken = readers({ pageCount: async () => { throw new Error('native PDF reader not ready'); } });
    await expect(readStatementFile({ name: 'jan.pdf', path: '/x/jan.pdf' }, broken, 2026)).rejects.toThrow(/jan\.pdf.*could not be opened.*native PDF reader not ready/);
    const log = getLastStatementRunLog();
    expect(log?.stages.some((stage) => stage.stage === 'page_count' && !stage.ok)).toBe(true);
    expect(formatStatementStages(log)).toContain('FAILED page_count');
  });

  it('does not throw when a page cannot be drawn; it keeps a note and an empty page so the tie-out flags the gap', async () => {
    const failing = readers({ renderPage: async () => { throw new Error('render failed'); } });
    const file = await readStatementFile({ name: 'jan.pdf', path: '/x/jan.pdf' }, failing, 2026);
    expect(file.pages).toHaveLength(1);
    expect(file.pages[0].text).toBe('');
    expect(file.notes.join(' ')).toMatch(/Page 1 could not be drawn \(render failed\)/);
    const result = processStatement({ fileName: 'jan.pdf', pages: file.pages }, emptyRules(), { year: 2026 });
    expect(result.check.status).toBe('unchecked');
    expect(statementEvidence(result).verified).toBe(false);
  });

  it('still reads a page from OCR when its embedded text fails', async () => {
    const failing = readers({ pageText: async () => { throw new Error('text layer broken'); } });
    const file = await readStatementFile({ name: 'jan.pdf', path: '/x/jan.pdf' }, failing, 2026);
    expect(file.pages[0].source).toBe('ocr');
    expect(file.pages[0].text).toContain('SHOP 1.00 DR');
    expect(file.notes.join(' ')).toMatch(/embedded|PDF text could not be read/i);
  });
});

describe('statement evidence and checksum', () => {
  const statement = () => processStatement({ fileName: 'dec.pdf', pages: [{ source: 'text', text: STATEMENT }] }, emptyRules(), { year: 2026 });

  it('records a stable checksum, source totals, no exceptions and a verified result', () => {
    const a = statementEvidence(statement(), { rawText: STATEMENT, now: 123 });
    const b = statementEvidence(statement(), { rawText: STATEMENT, now: 999 });
    expect(a.checksum).toMatch(/^[a-f0-9]{64}$/);
    expect(a.checksum).toBe(b.checksum);
    expect(a.checksum).toBe(statementChecksum(statement(), STATEMENT));
    expect(a.verified).toBe(true);
    expect(a.transactions).toBe(3);
    expect(a.exceptions).toEqual([]);
    expect(a.openingCents).toBe(100000);
    expect(a.closingCents).toBe(341000);
    expect(formatStatementEvidence(a)).toContain('verified against the source balances');
    expect(formatStatementEvidence(a)).toContain('Checksum: ');
    const saved = JSON.parse(statementEvidenceJson(statement(), a));
    expect(saved.sourceTotals.closingCents).toBe(341000);
    expect(saved.transactions.map((row: { date: string }) => row.date)).toEqual(['2026-12-02', '2026-12-03', '2026-12-05']);
  });

  it('lists exceptions and marks an unbalanced statement as not verified', () => {
    const bad = processStatement({ fileName: 'dec.pdf', pages: [{ source: 'text', text: STATEMENT.replace('3,410.00', '3,500.00') }] }, emptyRules(), { year: 2026 });
    const evidence = statementEvidence(bad);
    expect(evidence.verified).toBe(false);
    expect(evidence.exceptions.join(' ')).toMatch(/Off by 90\.00|closing balance/);
    expect(formatStatementEvidence(evidence)).toMatch(/Exceptions \([1-9]\d*\)/);
  });
});

describe('statement tool fallbacks (first use)', () => {
  beforeEach(() => { useChatStore.setState({ conversations: [], activeConversationId: null }); });
  afterEach(() => { jest.restoreAllMocks(); });

  function attachPdf(): string {
    const id = useChatStore.getState().createConversation('m');
    useChatStore.getState().setActiveConversation(id);
    useChatStore.getState().addMessage(id, { role: 'user', content: 'convert this', attachments: [{ id: 'a1', type: 'document', uri: 'file:///s.pdf', fileName: 'dec.pdf', textContent: STATEMENT }] });
    return id;
  }

  it('falls back to the document text when the PDF page reader cannot run', async () => {
    const id = attachPdf();
    const { documentService } = require('../../../src/services/documentService');
    jest.spyOn(documentService, 'withLocalCopy').mockRejectedValue(new Error('native module missing'));
    jest.spyOn(documentService, 'textFromPicked').mockResolvedValue(STATEMENT);
    const reply = await runStatementTool({ year: '2026' }, id);
    expect(reply).toMatch(/Read 3 transactions from "dec\.pdf"/);
    expect(reply).toContain('Ties out:');
    expect(reply).toContain('Verification: verified');
    expect(reply).toContain('Evidence file: Statements/dec.evidence.json');
  });

  it('returns a plain failure and failed steps when neither the PDF path nor the text fallback works', async () => {
    const id = attachPdf();
    const { documentService } = require('../../../src/services/documentService');
    jest.spyOn(documentService, 'withLocalCopy').mockRejectedValue(new Error('native module missing'));
    jest.spyOn(documentService, 'textFromPicked').mockRejectedValue(new Error('unreadable attachment'));
    const reply = await runStatementTool({ year: '2026' }, id);
    expect(reply).toMatch(/Could not read "dec\.pdf": native module missing/);
  });
});

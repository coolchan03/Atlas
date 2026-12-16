/** A client's statements end to end on made-up PDFs: read, tie out, check pictures, corrections kept, files written. */
const mockFiles = new Map<string, string>();
const mockPdfs: Record<string, string[]> = {};
const mockVision = { reply: '', transcripts: {} as Record<string, string>, transcriptionCalls: 0 };

jest.mock('react-native-fs', () => ({
  __esModule: true,
  default: {
    exists: async (p: string) => mockFiles.has(p),
    readFile: async (p: string) => mockFiles.get(p) ?? '',
    writeFile: async (p: string, c: string) => { mockFiles.set(p, c); },
    unlink: async (p: string) => { mockFiles.delete(p); },
    mkdir: async () => undefined,
  },
}));
jest.mock('../../../src/atlasTools/deviceTools', () => ({ workspaceDir: async () => '/ws' }));
jest.mock('../../../src/services/documentService', () => ({ documentService: { withLocalCopy: async (uri: string, _n: string, work: (p: string) => Promise<unknown>) => work(uri) } }));
jest.mock('../../../src/services/pdfExtractor', () => ({
  pdfPageCount: async (p: string) => mockPdfs[p].length,
  pdfExtractPages: async (p: string, i: number, n: number) => mockPdfs[p].slice(i, i + n),
  pdfRenderPage: async (_p: string, i: number) => `/cache/pdf-page-${i}.png`,
}));
jest.mock('../../../src/services/textReader', () => ({ readPictureText: async () => undefined, toUri: (p: string) => p }));
jest.mock('../../../src/services/llm', () => ({ llmService: { isModelLoaded: () => true, supportsVision: () => true, generateResponse: async (m: Array<{ content: string; attachments?: Array<{ uri: string }> }>) => {
  if (m[0].content.startsWith('This page shows pictures of paid bank checks')) return mockVision.reply;
  if (m[0].content.startsWith('Transcribe all the text')) { mockVision.transcriptionCalls += 1; return mockVision.transcripts[m[0].attachments?.[0]?.uri ?? ''] ?? ''; }
  return '';
} } }));
jest.mock('../../../src/services/llmJobQueue', () => ({ runBackgroundJob: (fn: () => unknown) => fn() }));

import { addStatements, correctVendor, forgetStatement, openBook } from '../../../src/practice/statementService';

const PAGES = [
  `Sample Community Bank
Statement period: December 15, 2025 through January 14, 2026
Account number: XXXXXX4821
Beginning Balance $2,000.00
Ending Balance $1,737.65
ELECTRONIC WITHDRAWALS
12/28 Card Purchase 12/27 SQ *JOES COFFEE 4421 Portland OR Card 9917 12.35
Total Electronic Withdrawals $12.35`,
  `Sample Community Bank   Account XXXXXX4821   Page 2 of 3
CHECKS PAID
Check number   Date paid   Amount
1043 12/22 250.00
Total Checks Paid $250.00`,
  `Page 3 of 3
Check Images
The pictures below show the front of each check paid this period.
#1043 $250.00 12/22/2025`,
];

const client = { id: 'c1', name: 'Brightwater Studio' } as Parameters<typeof openBook>[0];
const folder = '/ws/Clients/Brightwater Studio/Bank statements';

beforeEach(() => {
  mockFiles.clear();
  mockPdfs['/picked/dec.pdf'] = PAGES;
  mockPdfs['/picked/again.pdf'] = PAGES;
  mockPdfs['/picked/blank.pdf'] = ['', ''];
  mockVision.reply = '[{"number":"1043","amount":"250.00","payee":"Greenline Lawn","memo":"Dec mowing"}]';
  mockVision.transcripts = {};
  mockVision.transcriptionCalls = 0;
});

it('adds statements, skips a repeat and unreadable files, and writes the CSVs', async () => {
  const progress: string[] = [];
  const { state, results } = await addStatements(client, [
    { name: '2026-01 checking.pdf', uri: '/picked/dec.pdf' },
    { name: 'again.pdf', uri: '/picked/again.pdf' },
    { name: 'blank.pdf', uri: '/picked/blank.pdf' },
    { name: 'notes.docx', uri: '/picked/notes.docx' },
  ], (t) => progress.push(t));
  expect(results.map((r) => r.outcome)).toEqual(['added', 'same', 'failed', 'failed']);
  expect(mockVision.transcriptionCalls).toBe(0); // selectable statement text tied; no vision page re-read
  expect(results[0].text).toMatch(/^Ties out/);
  expect(progress[0]).toBe('1 of 4, 2026-01 checking.pdf: page 1 of 3');
  const check = state.views[0].rows.find((r) => r.checkNumber === '1043')!;
  expect(check).toMatchObject({ vendor: 'Greenline Lawn', vendorFrom: 'picture', checkMemo: 'Dec mowing' });
  expect([...mockFiles.keys()].sort()).toEqual([
    `${folder}/.atlas-statements.json`,
    `${folder}/Account 4821 2025-12-15 to 2026-01-14.csv`,
    `${folder}/Brightwater Studio all statements.csv`,
    `${folder}/Read me first.txt`,
  ]);
});

it('keeps a correction for the client and removes a statement with its CSV', async () => {
  await addStatements(client, [{ name: 'dec.pdf', uri: '/picked/dec.pdf' }], () => undefined);
  const coffee = (await openBook(client)).views[0].rows.find((r) => r.vendor === "Joe's Coffee")!;
  const fixed = await correctVendor(client, { key: coffee.vendorKey, direction: 'out', vendor: 'Blue Door Coffee', category: 'Supplies' });
  expect(fixed.views[0].rows.find((r) => r.vendorKey === coffee.vendorKey)).toMatchObject({ vendor: 'Blue Door Coffee', category: 'Supplies', categoryFrom: 'you' });
  expect(mockFiles.get(`${folder}/Brightwater Studio all statements.csv`)).toContain('Blue Door Coffee,Your rule,Supplies,Your rule');
  const reopened = await openBook(client);
  expect(reopened.book.rules.vendorNames[coffee.vendorKey]).toBe('Blue Door Coffee');
  const after = await forgetStatement(client, reopened.book.statements[0].id);
  expect(after.views).toHaveLength(0);
  expect(mockFiles.has(`${folder}/Account 4821 2025-12-15 to 2026-01-14.csv`)).toBe(false);
});

it('re-reads a selectable PDF with the picture model when figures fail reconciliation, and accepts only a proved tie', async () => {
  const textLayer = `Sample Community Bank\nAccount number: 4821\nBeginning Balance 100.00\nELECTRONIC WITHDRAWALS\n01/02 Coffee Shop 14.00\nTotal Electronic Withdrawals 14.00\nEnding Balance 90.00`;
  const visualLayer = textLayer.replace('14.00', '10.00').replace('14.00', '10.00');
  mockPdfs['/picked/off.pdf'] = [textLayer];
  mockVision.transcripts['/cache/pdf-page-0.png'] = visualLayer;

  const progress: string[] = [];
  const corrected = await addStatements(client, [{ name: 'off.pdf', uri: '/picked/off.pdf' }], (t) => progress.push(t));
  expect(mockVision.transcriptionCalls).toBe(1); // first vision transcription happens only after the tie-out fails
  expect(corrected.state.views[0].check.status).toBe('ties');
  expect(corrected.state.views[0].rows[0].cents).toBe(-1000);
  expect(progress.join(' ')).toMatch(/Re-reading the PDF pages with the picture model/);

  mockPdfs['/picked/off.pdf'] = [textLayer];
  mockVision.transcripts['/cache/pdf-page-0.png'] = textLayer;
  const unresolved = await addStatements(client, [{ name: 'off.pdf', uri: '/picked/off.pdf' }], () => undefined);
  const unresolvedView = unresolved.state.views.find((view) => view.rows.some((row) => row.cents === -1400))!;
  expect(unresolvedView.check.status).toBe('off');
  expect(unresolvedView.notes.join(' ')).toMatch(/picture-model re-read also did not prove/);
});

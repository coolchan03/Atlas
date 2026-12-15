/**
 * Client bank statements to CSV. Every statement here is made up: invented names, amounts and account numbers.
 */
import { piecesToLines } from '../../../src/accounting/bankStatements/ocrLayout';
import { findPeriod, readStatement, type StatementPage } from '../../../src/accounting/bankStatements/readStatement';
import { tieOut } from '../../../src/accounting/bankStatements/tieOut';
import { guessVendor } from '../../../src/accounting/bankStatements/vendor';
import { DEFAULT_CHART, guessCategory, parseChart } from '../../../src/accounting/bankStatements/categories';
import { checkNumber, matchChecks, readCheckReply } from '../../../src/accounting/bankStatements/checks';
import { classifyRows, combinedRows, emptyRules, reviewGroups, rowsToCsv, teach } from '../../../src/accounting/bankStatements/classify';
import { processStatement, overlaps } from '../../../src/accounting/bankStatements/processStatement';
import { readStatementFile, type PageReaders } from '../../../src/accounting/bankStatements/statementFile';
import { addStatement, bookFiles, correct, emptyBook, loadBook, removeStatement, safeName, saveBook, setChart, viewBook } from '../../../src/accounting/bankStatements/clientBook';

const text = (t: string): StatementPage => ({ text: t, source: 'text' });

/** A sectioned statement: amounts printed without signs, the sign comes from the section. Crosses the new year. */
const SECTIONED = [
  text(`Sample Community Bank
Statement period: December 15, 2025 through January 14, 2026
Account number: XXXXXX4821
CHECKING SUMMARY
Beginning Balance $2,000.00
Deposits and Additions 2 3,150.00
Checks Paid 2 -425.00
Electronic Withdrawals 3 -317.35
Fees 1 -12.00
Ending Balance $4,395.65
DEPOSITS AND ADDITIONS
12/19 Mobile Deposit Ref 5512 1,150.00
01/03 Square Inc Deposit 260103 Brightwater Studio 2,000.00
Total Deposits and Additions $3,150.00`),
  text(`Page 2 of 3
CHECKS PAID
1043 12/22 250.00
1044 * 01/06 175.00
Total Checks Paid $425.00
ELECTRONIC WITHDRAWALS
12/28 Card Purchase 12/27 SQ *JOES COFFEE 4421 Portland OR Card 9917 14.85
01/02 Card Purchase 01/01 Shell Oil 57442 Salem OR Card 9917 52.50
01/09 Orig CO Name:Tallpine Insurance Co Orig ID:9876 Desc Date:260109 CO Entry Descr:Ins Prem Sec:PPD 250.00
Total Electronic Withdrawals $317.35
FEES
01/14 Monthly Service Fee 12.00
Total Fees $12.00
DAILY ENDING BALANCE
12/19 3,150.00 12/22 2,900.00
01/03 4,900.00 01/14 4,395.65`),
  text(`Page 3 of 3
Check Images
The pictures below show the front of each check paid this period.
#1043 $250.00 12/22/2025   #1044 $175.00 01/06/2026`),
];

describe('reading a statement', () => {
  it('reads every row with the right sign, year and section, and ties out', () => {
    const read = readStatement(SECTIONED.slice(0, 2));
    expect(read.period).toEqual({ start: '2025-12-15', end: '2026-01-14' });
    expect(read.account).toBe('4821');
    expect(read.openingCents).toBe(200000);
    expect(read.closingCents).toBe(439565);
    expect(read.rows.map((r) => [r.date, r.cents])).toEqual([
      ['2025-12-19', 115000], ['2026-01-03', 200000], ['2025-12-22', -25000], ['2026-01-06', -17500],
      ['2025-12-28', -1485], ['2026-01-02', -5250], ['2026-01-09', -25000], ['2026-01-14', -1200],
    ]);
    expect(read.rows[2].description).toBe('Check 1043');
    expect(read.rows[3].description).toBe('Check 1044');
    expect(read.rows.every((r) => r.signFrom === 'section')).toBe(true);
    expect(read.summary).toEqual({ inCents: 315000, outCents: 75435 });
    expect(read.sectionTotals.every((s) => s.statedCents === s.rowsCents)).toBe(true);
    const check = tieOut(read);
    expect(check.status).toBe('ties');
    expect(check.where).toEqual([]);
  });

  it('takes the sign from the running balance when amounts are unsigned', () => {
    const read = readStatement([text(`Statement Period 03/01/2026 - 03/31/2026
Beginning balance 500.00
03/02 PAYROLL DEPOSIT HARBOR LOGISTICS 1,200.00 1,700.00
03/05 ATM WITHDRAWAL 123 MAIN ST 200.00 1,500.00
03/09 ONLINE TRANSFER TO SAV XXXX7720 300.00 1,200.00
03/15 ZELLE PAYMENT FROM DANA REYES CONF# 88123 75.00 1,275.00
Ending balance 1,275.00`)]);
    expect(read.rows.map((r) => r.cents)).toEqual([120000, -20000, -30000, 7500]);
    expect(read.rows.every((r) => r.signFrom === 'balance')).toBe(true);
    expect(tieOut(read).status).toBe('ties');
  });

  it('finds the period in the usual ways', () => {
    expect(findPeriod('For the period 02/01/26 to 02/28/26')).toEqual({ start: '2026-02-01', end: '2026-02-28' });
    expect(findPeriod('Dec 1 - Dec 31, 2025')).toEqual({ start: '2025-12-01', end: '2025-12-31' });
    expect(findPeriod('Dec 15 - Jan 14, 2026')).toEqual({ start: '2025-12-15', end: '2026-01-14' });
    expect(findPeriod('no dates here')).toBeUndefined();
  });

  it('does not glue page headers onto the last description of a page', () => {
    const read = readStatement([text('Beginning balance 10.00\n03/02 COFFEE CART 2.00 DR\nPage 1 of 2'), text('Page 2 of 2\n03/03 BAKERY DOWNTOWN 3.00 DR\nEnding balance 5.00')], { year: 2026 });
    expect(read.rows.map((r) => r.description)).toEqual(['COFFEE CART', 'BAKERY DOWNTOWN']);
  });
});

describe('finding where a statement does not tie out', () => {
  it('points at the section that is short and never fills the gap', () => {
    const missing = SECTIONED[1].text.replace('01/02 Card Purchase 01/01 Shell Oil 57442 Salem OR Card 9917 52.50\n', '');
    const read = readStatement([SECTIONED[0], text(missing)]);
    const check = tieOut(read);
    expect(check.status).toBe('off');
    expect(check.differenceCents).toBe(-5250);
    expect(check.headline).toMatch(/Off by 52\.50/);
    expect(check.where[0]).toMatch(/ELECTRONIC WITHDRAWALS.*52\.50 is missing/);
    expect(read.rows).toHaveLength(7);
  });

  it('names a row whose sign looks wrong', () => {
    const read = readStatement([text('Beginning balance 100.00\n04/01 CUSTOMER PAYMENT 40.00 DR\n04/02 SUPPLY HOUSE 10.00 DR\nEnding balance 130.00')], { year: 2026 });
    const check = tieOut(read);
    expect(check.status).toBe('off');
    expect(check.where.join(' ')).toMatch(/row 1 .*wrong sign/);
  });

  it('says when the balances are missing instead of claiming it is complete', () => {
    const check = tieOut(readStatement([text('04/01 CUSTOMER PAYMENT 40.00')], { year: 2026 }));
    expect(check.status).toBe('unchecked');
    expect(check.headline).toMatch(/opening and closing balance could not be found/);
  });
});

describe('vendor and customer names', () => {
  it.each([
    ['SQ *JOES COFFEE 4421 PORTLAND OR', "Joe's Coffee"],
    ['Card Purchase 01/01 Shell Oil 57442 Salem OR Card 9917', 'Shell'],
    ['AMZN Mktp US*2K4LL0 Amzn.com/bill WA', 'Amazon'],
    ['ZELLE PAYMENT FROM DANA REYES CONF# 88123', 'Dana Reyes'],
    ['Orig CO Name:Tallpine Insurance Co Orig ID:9876 Desc Date:260109 CO Entry Descr:Ins Prem Sec:PPD', 'Tallpine Insurance Co'],
    ['BRIGHTWATER STUDIO DES:PAYROLL ID:000123 INDN:SAMPLE', 'Brightwater Studio'],
    ['ATM WITHDRAWAL 123 MAIN ST', 'ATM cash withdrawal'],
    ['ONLINE TRANSFER TO SAV XXXX7720', 'Transfer to account ending 7720'],
    ['Monthly Service Fee', 'Bank fee'],
    ['TST* BLUE HERON GRILL SEATTLE WA', 'Blue Heron Grill'],
    ['Check 1043', 'Check 1043'],
  ])('%s -> %s', (description: string, name: string) => {
    expect(guessVendor(description).name).toBe(name);
  });
});

describe('categories', () => {
  it('guesses only categories on the client chart', () => {
    expect(guessCategory({ description: 'SHELL OIL 5744', vendor: 'Shell', direction: 'out' }, DEFAULT_CHART)).toEqual({ category: 'Fuel / gas', sure: true });
    expect(guessCategory({ description: 'ATM WITHDRAWAL', vendor: 'ATM cash withdrawal', direction: 'out' }, DEFAULT_CHART).category).toBe("Owner's draws");
    expect(guessCategory({ description: 'MOBILE DEPOSIT', vendor: 'Mobile Deposit', direction: 'in' }, DEFAULT_CHART).category).toBe('Sales / income');
    const small = parseChart('Fuel / gas\nMeals, Owner\'s draws\nmeals');
    expect(small).toEqual(['Fuel / gas', 'Meals', "Owner's draws", 'Uncategorized']);
    expect(guessCategory({ description: 'AUTOZONE 1234', vendor: 'AutoZone', direction: 'out' }, small)).toEqual({ category: 'Uncategorized', sure: false });
  });
});

describe('remembering corrections for a client', () => {
  it('applies a correction to every row from that vendor going the same way, and marks guesses', () => {
    const result = processStatement({ fileName: '2026-01 checking.pdf', pages: SECTIONED.slice(0, 2) }, emptyRules());
    const coffee = result.rows.find((r) => r.vendor === "Joe's Coffee")!;
    expect(coffee.category).toBe('Meals');
    expect(coffee.categoryFrom).toBe('guess');
    const rules = teach(emptyRules(), { key: coffee.vendorKey, direction: 'out', vendor: "Joe's Coffee Roasters", category: 'Supplies' });
    const again = classifyRows(result.read.rows, rules).rows.find((r) => r.vendorKey === coffee.vendorKey)!;
    expect(again).toMatchObject({ vendor: "Joe's Coffee Roasters", vendorFrom: 'you', category: 'Supplies', categoryFrom: 'you' });
    expect(() => teach(rules, { key: 'X', direction: 'out', category: 'Not a category' })).toThrow('not one of');
    expect(reviewGroups(classifyRows(result.read.rows, rules).rows).some((g) => g.key === coffee.vendorKey)).toBe(false);
    expect(reviewGroups(result.rows).some((g) => g.key === coffee.vendorKey)).toBe(true);
  });
});

describe('checks', () => {
  it('reads check numbers, matches pictures by number and amount, and lets typed payees win', () => {
    expect(checkNumber({ description: 'CHECK # 001043' })).toBe('1043');
    expect(checkNumber({ description: '1043', section: 'CHECKS PAID' })).toBe('1043');
    expect(checkNumber({ description: 'Shell' })).toBeUndefined();
    const pictures = readCheckReply('```json\n[{"number":"1043","date":"12/20","amount":"$250.00","payee":"Mike Lopez","memo":"lawn care"},{"number":"1044","amount":"157.00","payee":"Rosa Diaz"},{"payee":"no number"}]\n```', 3, 2025);
    expect(pictures).toHaveLength(2);
    expect(pictures[0]).toEqual({ number: '1043', page: 3, payee: 'Mike Lopez', memo: 'lawn care', date: '2025-12-20', amountCents: 25000 });
    const read = readStatement(SECTIONED.slice(0, 2));
    const matched = matchChecks(read.rows, pictures, {});
    expect(matched.byRow.get(3)).toEqual({ number: '1043', payee: 'Mike Lopez', memo: 'lawn care', from: 'picture' });
    expect(matched.byRow.get(4)?.payee).toBeUndefined();
    expect(matched.notes[0]).toMatch(/Check 1044: the picture on page 3 shows 157\.00, the statement lists 175\.00/);
    const typed = matchChecks(read.rows, pictures, { 1043: { payee: 'Michael Lopez' } });
    expect(typed.byRow.get(3)).toEqual({ number: '1043', payee: 'Michael Lopez', from: 'you' });
  });

  it('uses the payee as the vendor and remembers a typed payee', () => {
    const read = readStatement(SECTIONED.slice(0, 2));
    const pictures = readCheckReply('[{"number":"1043","amount":"250.00","payee":"Greenline Lawn","memo":"December mowing"}]', 3, 2025);
    const rows = classifyRows(read.rows, emptyRules(), pictures).rows;
    expect(rows[2]).toMatchObject({ vendor: 'Greenline Lawn', vendorFrom: 'picture', checkNumber: '1043', checkMemo: 'December mowing' });
    const rules = teach(emptyRules(), { key: rows[3].vendorKey, direction: 'out', vendor: 'Ana Ruiz', category: 'Contract labor', check: { number: '1044' } });
    expect(rules.checkPayees['1044']).toEqual({ payee: 'Ana Ruiz' });
    const after = classifyRows(read.rows, rules).rows[3];
    expect(after).toMatchObject({ vendor: 'Ana Ruiz', vendorFrom: 'you', category: 'Contract labor', categoryFrom: 'you' });
  });
});

describe('reading a file page by page', () => {
  const pdf = (pages: string[], extra: Partial<PageReaders> = {}): PageReaders => ({
    pageCount: async () => pages.length,
    pageText: async (_p, i) => pages[i],
    renderPage: async (_p, i) => `/cache/page-${i}.png`,
    ...extra,
  });

  it('uses the PDF text, falls back to the text reader for a scan, and reads check pictures with the picture model', async () => {
    const seen: string[] = [];
    const readers = pdf([SECTIONED[0].text, '', SECTIONED[2].text], {
      ocr: async () => [
        { text: 'CHECKS PAID', left: 10, top: 10, width: 100, height: 10 },
        { text: '1043 12/22', left: 10, top: 30, width: 60, height: 10 },
        { text: '250.00', left: 300, top: 31, width: 40, height: 10 },
      ],
      vision: async (image, prompt) => { seen.push(image); return /checks/i.test(prompt) ? '[{"number":"1043","amount":"250.00","payee":"Greenline Lawn"}]' : ''; },
      discard: async (image) => { seen.push(`gone ${image}`); },
    });
    const file = await readStatementFile({ name: 'jan.pdf', path: '/x/jan.pdf' }, readers, 2026);
    expect(file.pages.map((p) => p.source)).toEqual(['text', 'ocr', 'text']);
    expect(file.pages[1].text).toBe('CHECKS PAID\n1043 12/22   250.00');
    expect(file.pages[2].text.trim()).toBe('Page 3 of 3');
    expect(file.pictures[0].payee).toBe('Greenline Lawn');
    expect(seen).toContain('/cache/page-2.png');
    expect(seen).toContain('gone /cache/page-1.png');
  });

  it('says when check pictures could not be read', async () => {
    const file = await readStatementFile({ name: 'jan.pdf', path: '/x' }, pdf([SECTIONED[0].text, SECTIONED[1].text, SECTIONED[2].text]), 2026);
    expect(file.notes.join(' ')).toMatch(/Page 3 shows check pictures\. Load a model that can see pictures/);
    expect(file.pictures).toEqual([]);
  });

  it('can force selectable PDF pages through the picture model on a reconciliation retry', async () => {
    const seen: string[] = [];
    const readers = pdf([SECTIONED[0].text], {
      forceVision: true,
      vision: async (image, prompt) => { seen.push(`${image}:${prompt.startsWith('Transcribe')}`); return SECTIONED[0].text; },
      discard: async (image) => { seen.push(`discard:${image}`); },
    });
    const file = await readStatementFile({ name: 'jan.pdf', path: '/x/jan.pdf' }, readers, 2026);
    expect(file.pages[0]).toMatchObject({ text: SECTIONED[0].text, source: 'vision' });
    expect(seen).toContain('/cache/page-0.png:true');
    expect(seen).toContain('discard:/cache/page-0.png');
  });
});

describe('layout of text read from a picture', () => {
  it('joins pieces on the same row in reading order and keeps columns apart', () => {
    expect(piecesToLines([
      { text: '45.10', left: 0.8, top: 0.2, width: 0.05, height: 0.02 },
      { text: '01/07', left: 0.05, top: 0.205, width: 0.05, height: 0.02 },
      { text: 'SHELL OIL', left: 0.12, top: 0.2, width: 0.1, height: 0.02 },
      { text: 'Beginning balance', left: 0.05, top: 0.1, width: 0.2, height: 0.02 },
    ])).toEqual(['Beginning balance', '01/07 SHELL OIL   45.10']);
  });
});

describe('CSV files', () => {
  it('writes one row per transaction with the sources, and makes formulas plain text', () => {
    const result = processStatement({ fileName: 'jan.pdf', pages: [text('Beginning balance 10.00\n05/01 =HYPERLINK EVIL 1.00 DR\nEnding balance 9.00')] }, emptyRules(), { year: 2026 });
    const csv = rowsToCsv(result.rows.map((r) => ({ ...r, statement: 'jan.pdf' })));
    const [header, row] = csv.trim().split('\n');
    expect(header).toBe('Date,Description,Amount,Vendor or customer,Vendor source,Category,Category source,Check number,Check memo,Statement,Account,Page');
    expect(row).toMatch(/^2026-05-01,'=HYPERLINK EVIL,-1\.00,/);
    expect(row).toMatch(/,Guess,/);
  });

  it('puts several statements in date order and spots overlapping periods', () => {
    const rows = combinedRows([
      { date: '2026-02-01', statement: 'feb', order: 1 },
      { date: '2026-01-03', statement: 'jan', order: 2 },
      { date: '2026-01-03', statement: 'jan', order: 1 },
    ] as never[]) as Array<{ statement: string; order: number }>;
    expect(rows.map((r) => `${r.statement}${r.order}`)).toEqual(['jan1', 'jan2', 'feb1']);
    expect(overlaps([{ fileName: 'a', account: '1', start: '2026-01-01', end: '2026-01-31' }, { fileName: 'b', account: '1', start: '2026-01-15', end: '2026-02-14' }, { fileName: 'c', account: '2', start: '2026-01-01', end: '2026-01-31' }])).toHaveLength(1);
  });
});

describe("a client's book of statements", () => {
  const RUNNING_FEB = [text(`Sample Community Bank
Statement period: January 15, 2026 through February 14, 2026
Account number: XXXXXX4821
Beginning Balance 4,395.65
01/20 Card Purchase 01/19 SQ *JOES COFFEE 4421 Portland OR Card 9917 -9.10 4,386.55
02/02 Zelle Payment To Ana Ruiz Conf# 8812 -300.00 4,086.55
02/10 Square Inc Deposit 260210 Brightwater Studio 1,200.00 5,286.55
Ending Balance 5,286.55`)];

  it('adds statements, catches the same one twice, and keeps a correction for later statements', () => {
    const dec = processStatement({ fileName: '2026-01 checking.pdf', pages: SECTIONED.slice(0, 2) }, emptyRules());
    let { book, added } = addStatement(emptyBook(), dec, { id: 's1', at: 1 });
    expect(added?.fileName).toBe('2026-01 checking.pdf');
    expect(addStatement(book, processStatement({ fileName: 'copy.pdf', pages: SECTIONED.slice(0, 2) }, book.rules), { id: 's2', at: 2 }).sameAs).toBe('2026-01 checking.pdf');
    const coffee = viewBook(book)[0].rows.find((r) => r.vendor === "Joe's Coffee")!;
    book = correct(book, { key: coffee.vendorKey, direction: 'out', category: 'Supplies' });
    ({ book } = addStatement(book, processStatement({ fileName: '2026-02 checking.pdf', pages: RUNNING_FEB }, book.rules), { id: 's3', at: 3 }));
    const views = viewBook(book);
    expect(views.map((v) => v.check.status)).toEqual(['ties', 'ties']);
    expect(views.map((v) => v.csvName)).toEqual(['Account 4821 2025-12-15 to 2026-01-14.csv', 'Account 4821 2026-01-15 to 2026-02-14.csv']);
    const febCoffee = views[1].rows.find((r) => r.vendorKey === coffee.vendorKey)!;
    expect(febCoffee).toMatchObject({ category: 'Supplies', categoryFrom: 'you' });
    const files = bookFiles(book, 'Brightwater Studio');
    expect(files.map((f) => f.name)).toEqual([...views.map((v) => v.csvName), 'Brightwater Studio all statements.csv', 'Read me first.txt']);
    const combined = files[2].content.trim().split('\n');
    expect(combined).toHaveLength(1 + views[0].rows.length + views[1].rows.length);
    expect(combined[1].startsWith('2025-12-19,')).toBe(true);
    expect(files[3].content).toMatch(/All 2 statements tie out/);
    expect(viewBook(removeStatement(book, 's1'))).toHaveLength(1);
  });

  it('reads back a saved book, and starts fresh from a damaged one', () => {
    const { book } = addStatement(emptyBook(), processStatement({ fileName: 'a.pdf', pages: SECTIONED.slice(0, 2) }, emptyRules()), { id: 's1', at: 1 });
    const back = loadBook(saveBook(setChart(book, ['Sales / income', 'Meals', 'Uncategorized'])));
    expect(back.statements).toHaveLength(1);
    expect(back.rules.chart).toEqual(['Sales / income', 'Meals', 'Uncategorized']);
    expect(loadBook('{not json').statements).toEqual([]);
    expect(loadBook(null).rules.chart.length).toBeGreaterThan(10);
    expect(safeName('a/b:c*?.')).toBe('a b c');
  });
});

/** In-place Word, Excel and PowerPoint patching with untouched parts preserved and safe copy handling. */
import { buildZip, parseZip, readZipEntry, readZipText } from '../../../src/deliverables/zip';
import {
  OfficePatchError, officeKindFromName, patchNamedOfficeFile, patchOfficeBytes, saveEditedOfficeCopy, suggestedCopyPath,
} from '../../../src/deliverables/officePatch';

const docxFiles = () => ({
  '[Content_Types].xml': '<Types/>',
  'word/document.xml': '<w:document><w:body><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Hello </w:t></w:r><w:r><w:t>world</w:t></w:r></w:p><w:p><w:r><w:t>Keep me</w:t></w:r></w:p></w:body></w:document>',
  'word/styles.xml': '<w:styles><w:style w:styleId="bold"/></w:styles>',
  'word/media/logo.bin': Uint8Array.from([1, 5, 9, 13]),
});

const xlsxFiles = () => ({
  '[Content_Types].xml': '<Types/>',
  'xl/workbook.xml': '<workbook><sheets><sheet name="Data" sheetId="1" r:id="rId1"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
  'xl/sharedStrings.xml': '<sst xmlns="x" count="1" uniqueCount="1"><si><t>Old</t></si></sst>',
  'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" s="1"><v>5</v></c></row></sheetData></worksheet>',
  'xl/styles.xml': '<styleSheet/>',
});

const pptxFiles = () => ({
  '[Content_Types].xml': '<Types/>',
  'ppt/presentation.xml': '<p:presentation/>',
  'ppt/slides/slide1.xml': '<p:sld><a:p><a:r><a:t>Old title</a:t></a:r></a:p><a:p><a:r><a:t>Second line</a:t></a:r></a:p></p:sld>',
  'ppt/notesSlides/notesSlide1.xml': '<p:notes><a:p><a:r><a:t>Speaker note</a:t></a:r></a:p></p:notes>',
  'ppt/theme/theme1.xml': '<a:theme/>',
});

it('recognises Office kinds and makes copy names without touching the original', () => {
  expect(officeKindFromName('Report.DOCX')).toBe('docx');
  expect(officeKindFromName('book.xlsx')).toBe('xlsx');
  expect(officeKindFromName('deck.pptx')).toBe('pptx');
  expect(() => officeKindFromName('notes.txt')).toThrow(OfficePatchError);
  expect(suggestedCopyPath('/docs/report.docx')).toBe('/docs/report-edited.docx');
  expect(suggestedCopyPath('C:\\docs\\report.docx')).toBe('C:\\docs\\report-edited.docx');
  expect(suggestedCopyPath('/docs/report-edited.docx')).toBe('/docs/report-edited-2.docx');
  expect(suggestedCopyPath('/docs/a', new Set(['/docs/a-edited']))).toBe('/docs/a-edited-2');
});

it('patches docx text across runs, escapes it, and keeps styles and media byte-for-byte', () => {
  const input = buildZip(docxFiles(), { compress: true });
  const original = input.slice();
  const before = parseZip(input);
  const { bytes, summary } = patchOfficeBytes('docx', input, [{ old: 'Hello world', new: 'Привет & <safe>' }], { fileName: 'report.docx' });
  expect(summary).toEqual({ kind: 'docx', editCount: 1, changedParts: ['word/document.xml'], originalUnchanged: true, suggestedName: 'report-edited.docx' });
  expect(input).toEqual(original);
  expect(bytes).not.toEqual(input);
  const after = parseZip(bytes);
  expect(readZipText(bytes, 'word/document.xml')).toContain('Привет &amp; &lt;safe&gt;');
  expect(readZipText(bytes, 'word/document.xml')).toContain('Keep me');
  expect(readZipText(bytes, 'word/document.xml')).toContain('<w:rPr><w:b/></w:rPr>');
  for (const name of ['word/styles.xml', 'word/media/logo.bin']) {
    expect(after.find((entry) => entry.name === name)?.raw).toEqual(before.find((entry) => entry.name === name)?.raw);
  }
  expect(readZipEntry(bytes, after.find((entry) => entry.name === 'word/media/logo.bin')!)).toEqual(Uint8Array.from([1, 5, 9, 13]));
  expect(patchNamedOfficeFile('report.docx', input, [{ old: 'Keep me', new: 'Still here' }]).summary.kind).toBe('docx');
});

it('rejects docx missing matches, ambiguous edits, wrong parts and bad zip', () => {
  const input = buildZip(docxFiles());
  expect(() => patchOfficeBytes('docx', input, [{ old: 'Not there', new: 'x' }])).toThrow(/did not match|not match/i);
  const doubled = buildZip({ ...docxFiles(), 'word/document.xml': '<w:document><w:p><w:r><w:t>Same</w:t></w:r></w:p><w:p><w:r><w:t>Same</w:t></w:r></w:p></w:document>' });
  expect(() => patchOfficeBytes('docx', doubled, [{ old: 'Same', new: 'x' }])).toThrow(/matched 2 places|more than once/i);
  expect(() => patchOfficeBytes('docx', buildZip({ 'word/styles.xml': '<x/>' }), [{ old: 'a', new: 'b' }])).toThrow(/document\.xml is missing/i);
  expect(() => patchOfficeBytes('docx', Uint8Array.from([1, 2, 3]), [{ old: 'a', new: 'b' }])).toThrow(OfficePatchError);
  expect(() => patchOfficeBytes('docx', input, [])).toThrow(/No edits were given/i);
  expect(() => patchOfficeBytes('docx', buildZip(docxFiles()), [{ old: 'Keep me', new: 'x'.repeat(100_001) }])).toThrow(/too long/i);
});

it('edits xlsx strings through shared strings, keeps styles, and updates numbers, formulas and new cells', () => {
  const input = buildZip(xlsxFiles(), { compress: true });
  const { bytes, summary } = patchOfficeBytes('xlsx', input, [
    { cell: 'A1', value: 'New & <text>' },
    { cell: 'B1', value: 42 },
    { cell: 'C2', value: '=SUM(B1:B2)' },
    { cell: 'D3', value: 7 },
  ]);
  expect(summary.kind).toBe('xlsx');
  expect(summary.changedParts).toEqual(['xl/worksheets/sheet1.xml', 'xl/sharedStrings.xml']);
  const shared = readZipText(bytes, 'xl/sharedStrings.xml');
  expect(shared).toContain('<si><t>Old</t></si>');
  expect(shared).toContain('New &amp; &lt;text&gt;');
  expect(shared).toContain('count="1"');
  expect(shared).toContain('uniqueCount="2"');
  expect(shared).toContain('<si><t xml:space="preserve">New &amp; &lt;text&gt;</t></si>');
  const sheet = readZipText(bytes, 'xl/worksheets/sheet1.xml');
  expect(sheet).toMatch(/<c r="A1" t="s"><v>1<\/v><\/c>/);
  expect(sheet).toMatch(/<c r="B1" s="1"><v>42<\/v><\/c>/);
  expect(sheet).toMatch(/<c r="C2"><f>SUM\(B1:B2\)<\/f><\/c>/);
  expect(sheet).toMatch(/<row r="3"><c r="D3"><v>7<\/v><\/c><\/row>/);
  expect(parseZip(bytes).find((entry) => entry.name === 'xl/styles.xml')?.raw).toEqual(parseZip(input).find((entry) => entry.name === 'xl/styles.xml')?.raw);
});

it('updates xlsx shared-string counts correctly when a shared cell is replaced, added or removed', () => {
  const input = buildZip(xlsxFiles());
  const toText = patchOfficeBytes('xlsx', input, [{ cell: 'B1', value: 'Now text' }]);
  const sharedText = readZipText(toText.bytes, 'xl/sharedStrings.xml');
  expect(sharedText).toMatch(/<sst[^>]*count="2"[^>]*uniqueCount="2"/);
  expect(readZipText(toText.bytes, 'xl/worksheets/sheet1.xml')).toContain('<c r="B1" s="1" t="s"><v>1</v></c>');
  const toNumber = patchOfficeBytes('xlsx', input, [{ cell: 'A1', value: 9 }]);
  expect(readZipText(toNumber.bytes, 'xl/sharedStrings.xml')).toMatch(/<sst[^>]*count="0"[^>]*uniqueCount="1"/);
  expect(readZipText(toNumber.bytes, 'xl/worksheets/sheet1.xml')).toContain('<c r="A1"><v>9</v></c>');
});

it('updates shared-string counts with single-quoted attributes and does not duplicate single-quoted cells', () => {
  const files = {
    ...xlsxFiles(),
    'xl/sharedStrings.xml': "<sst xmlns='x' count='1' uniqueCount='1'><si><t>Old</t></si></sst>",
    'xl/worksheets/sheet1.xml': "<worksheet><sheetData><row r='1'><c r='A1' s='3' t='s'><v>0</v></c><c r='C1'><v>5</v></c></row></sheetData></worksheet>",
  };
  const input = buildZip(files);
  const { bytes } = patchOfficeBytes('xlsx', input, [{ cell: 'A1', value: 'New' }]);
  const shared = readZipText(bytes, 'xl/sharedStrings.xml');
  expect(shared).toContain("count='1'");
  expect(shared).toContain("uniqueCount='2'");
  const sheet = readZipText(bytes, 'xl/worksheets/sheet1.xml');
  expect(sheet.match(/<c\b[^>]*\br\s*=\s*["']A1["']/g)).toHaveLength(1);
  expect(sheet).toMatch(/<c r="A1" s="3" t="s"><v>1<\/v><\/c>/);
  expect(sheet).toContain('<c r=\'C1\'><v>5</v></c>');
});

it('edits inline-string workbooks without sharedStrings and resolves sheet by name', () => {
  const files = { ...xlsxFiles(), 'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" s="2"><v>1</v></c></row></sheetData></worksheet>' };
  delete (files as Record<string, string | Uint8Array>)['xl/sharedStrings.xml'];
  const input = buildZip(files);
  const { bytes, summary } = patchOfficeBytes('xlsx', input, [{ cell: 'A1', value: 'Inline & text' }], { sheet: 'Data' });
  expect(summary.changedParts).toEqual(['xl/worksheets/sheet1.xml']);
  expect(readZipText(bytes, 'xl/worksheets/sheet1.xml')).toContain('<c r="A1" s="2" t="inlineStr"><is><t xml:space="preserve">Inline &amp; text</t></is></c>');
  expect(() => patchOfficeBytes('xlsx', input, [{ cell: 'A1', value: 'x' }], { sheet: 'Missing' })).toThrow(/no worksheet named "Missing"/);
  expect(() => patchOfficeBytes('xlsx', input, [{ cell: 'bad', value: 'x' }])).toThrow(/valid reference/i);
  expect(() => patchOfficeBytes('xlsx', buildZip({ 'other.xml': '<x/>' }), [{ cell: 'A1', value: 'x' }])).toThrow(/no worksheet number 1/);
});

it('patches pptx slide and speaker-notes text while preserving theme parts', () => {
  const input = buildZip(pptxFiles());
  const before = parseZip(input);
  const { bytes, summary } = patchOfficeBytes('pptx', input, [
    { old: 'Old title', new: 'New title' },
    { old: 'Speaker note', new: 'Updated note' },
  ]);
  expect(summary.kind).toBe('pptx');
  expect(summary.editCount).toBe(2);
  expect(summary.changedParts.sort()).toEqual(['ppt/notesSlides/notesSlide1.xml', 'ppt/slides/slide1.xml']);
  expect(readZipText(bytes, 'ppt/slides/slide1.xml')).toContain('New title');
  expect(readZipText(bytes, 'ppt/slides/slide1.xml')).toContain('Second line');
  expect(readZipText(bytes, 'ppt/notesSlides/notesSlide1.xml')).toContain('Updated note');
  expect(parseZip(bytes).find((entry) => entry.name === 'ppt/theme/theme1.xml')?.raw).toEqual(before.find((entry) => entry.name === 'ppt/theme/theme1.xml')?.raw);
  expect(() => patchOfficeBytes('pptx', buildZip({ 'ppt/presentation.xml': '<p/>' }), [{ old: 'a', new: 'b' }])).toThrow(/no slides were found/i);
  expect(() => patchOfficeBytes('pptx', input, [{ old: 'Missing slide text', new: 'x' }])).toThrow(/did not match|not match/i);
});

it('writes edited bytes only to a fresh copy, never over the original', async () => {
  const written: Record<string, Uint8Array> = {};
  const existing = new Set(['/docs/report-edited.docx']);
  const io = { exists: async (path: string) => existing.has(path), write: async (path: string, bytes: Uint8Array) => { written[path] = bytes; existing.add(path); } };
  const bytes = buildZip(docxFiles());
  const target = await saveEditedOfficeCopy({ originalPath: '/docs/report.docx', bytes, io, existing });
  expect(target).toBe('/docs/report-edited-2.docx');
  expect(target).not.toBe('/docs/report.docx');
  expect(written[target]).toEqual(bytes);
  expect(written['/docs/report.docx']).toBeUndefined();
  await expect(saveEditedOfficeCopy({ originalPath: '   ', bytes, io })).rejects.toThrow(/path is empty/i);
});

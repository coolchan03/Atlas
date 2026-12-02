import { extractionFields, extractionRecords, matchExtraction, extractionCsv } from '../../../src/workflows/extraction';
test('validates explicit record boundaries and unique fields', () => {
  expect(extractionFields('Vendor, Total')).toEqual(['Vendor', 'Total']);
  expect(() => extractionFields('Total,total')).toThrow();
  expect(extractionRecords('first\n---\nsecond')).toEqual(['first','second']);
  expect(() => extractionRecords('x'.repeat(1601))).toThrow();
});
test('rejects ungrounded or conflicting candidates', () => {
  const rows = matchExtraction([
    { field: 'Total', value: '$20', quote: 'Total: $20' },
    { field: 'Total', value: '$30', quote: 'Total: $30' },
    { field: 'Vendor', value: 'Invented', quote: 'Vendor: Invented' },
  ], 'Total: $20\nTotal: $30', ['Total','Vendor']);
  expect(rows.map(r=>r.status)).toEqual(['conflicting','missing']);
});
test('exports evidence and formula-protects document-origin cells', () => {
  const cells = matchExtraction([{ field: 'Vendor', value: '=2+2', quote: 'Vendor: =2+2' }], 'Vendor: =2+2', ['Vendor']);
  expect(extractionCsv(['Vendor'], [{ record: 1, cells }])).toContain('"\'=2+2","Vendor: =2+2","source-matched"');
});

import { docxParts } from '../../src/services/docxExport';

it('sets a professional document in Calibri with a rule under the title, and a pretty one in Georgia', () => {
  const professional = docxParts('Report', '# Summary\nText.', 'professional')['word/document.xml'];
  expect(professional).toContain('w:ascii="Calibri"');
  expect(professional).toContain('w:color="1F3864"');
  expect(professional).toContain('<w:pBdr>');
  const pretty = docxParts('Report', '# Summary', 'pretty')['word/document.xml'];
  expect(pretty).toContain('w:ascii="Georgia"');
});

it('keeps the plain document free of the look', () => {
  const plain = docxParts('Report', '# Summary')['word/document.xml'];
  expect(plain).not.toContain('Calibri');
  expect(plain).not.toContain('<w:pBdr>');
  expect(plain).toBe(docxParts('Report', '# Summary', 'plain')['word/document.xml']);
});

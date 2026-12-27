/** Safe preview choice for the Test in sandbox button. */
import { previewableFile, previewKindForPath } from '../../../src/coding/safeFilePreview';
import { escapePreviewText } from '../../../src/services/sandbox/previewDocument';

it('maps safe file kinds and leaves binary files out', () => {
  expect(previewKindForPath('Sites/demo/index.html')).toBe('html');
  expect(previewKindForPath('styles/site.css')).toBe('css');
  expect(previewKindForPath('logo.svg')).toBe('svg');
  expect(previewKindForPath('README.md')).toBe('markdown');
  expect(previewKindForPath('data.json')).toBe('json');
  expect(previewKindForPath('src/app.tsx')).toBe('text');
  expect(previewKindForPath('photo.png')).toBeNull();
  expect(previewKindForPath('archive.zip')).toBeNull();
});

it('picks one safe file to open, with HTML first', () => {
  const files = [
    { path: 'notes.md', content: '# Notes' },
    { path: 'site/index.html', content: '<h1>Hello</h1>' },
    { path: 'logo.png', content: 'binary' },
  ];
  const chosen = previewableFile(files);
  expect(chosen?.file.path).toBe('site/index.html');
  expect(chosen?.language).toBe('html');
  expect(previewableFile([{ path: 'logo.png', content: 'binary' }])).toBeNull();
});

it('escapes file text for the safe text page', () => {
  expect(escapePreviewText('<script>alert(1)</script> & "x"')).toBe('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;x&quot;');
});

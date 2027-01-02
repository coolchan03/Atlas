/** Website preview helpers: entry choice, local CSS/JS inlining, missing files, structure checks and visible text. */
import { buildSitePreview, extractVisibleText, findHtmlEntry, siteProblems } from '../../../src/coding/sitePreview';
import { previewDocument } from '../../../src/services/sandbox/previewDocument';

const site = [
  { path: 'index.html', content: '<!doctype html><html><head><title>Local News</title><link rel="stylesheet" href="styles.css"></head><body><h1>Morning Brief</h1><div id="news"></div><script src="app.js"></script></body></html>' },
  { path: 'styles.css', content: 'h1 { color: #123456; }' },
  { path: 'app.js', content: 'document.getElementById("news").textContent = "Local story";' },
];

describe('site preview', () => {
  it('picks index.html first, then a nested index, then any HTML page', () => {
    expect(findHtmlEntry([{ path: 'about.html', content: '' }, { path: 'index.html', content: '' }])).toBe('index.html');
    expect(findHtmlEntry([{ path: 'about.html', content: '' }, { path: 'news/index.html', content: '' }])).toBe('news/index.html');
    expect(findHtmlEntry([{ path: 'about.html', content: '' }])).toBe('about.html');
    expect(findHtmlEntry([{ path: 'a.ts', content: '' }])).toBeNull();
  });

  it('inlines local CSS and JS and keeps the network on', () => {
    const built = buildSitePreview(site);
    expect(built.entryPath).toBe('index.html');
    expect(built.missing).toEqual([]);
    expect(built.document).toContain('<style data-atlas-source="styles.css">h1 { color: #123456; }</style>');
    expect(built.document).toContain('<script data-atlas-source="app.js">document.getElementById("news").textContent = "Local story";</script>');
    expect(built.document).not.toContain('src="app.js"');
    expect(built.document).not.toContain('href="styles.css"');
    expect(built.document).toContain('default-src * data: blob:');
    expect(built.document).toContain('connect-src *');
    expect(built.document).toContain("script-src * 'unsafe-inline'");
    expect(built.document).toContain('form-action *');
  });

  it('reports missing local files and ignores external links', () => {
    const built = buildSitePreview([
      { path: 'site/index.html', content: '<link rel="stylesheet" href="missing.css"><script src="https://cdn.example.com/app.js"></script><script src="nope.js"></script>' },
    ]);
    expect(built.missing).toEqual(['site/missing.css', 'site/nope.js']);
    expect(built.document).toContain('https://cdn.example.com/app.js');
    expect(built.document).toContain('Missing stylesheet: site/missing.css');
  });

  it('finds structure problems and missing assets before the preview opens', () => {
    const problems = siteProblems([
      { path: 'index.html', content: '<html><body><div><h1>Broken</h1></body></html>' },
      { path: 'app.js', content: 'function run() {' },
    ]);
    expect(problems.join('\n')).toMatch(/div is never closed|does not match/i);
    expect(problems.join('\n')).toMatch(/app\.js:1:.*never closed/);
  });

  it('removes script and style text from the visible text', () => {
    const text = extractVisibleText(previewDocument('html', '<html><head><title>T</title><style>.x{}</style></head><body><h1>Hi &amp; welcome</h1><script>alert(1)</script><p>Story</p></body></html>', { allowScripts: true }));
    expect(text).toBe('Hi & welcome Story');
  });

  it('turns scripts on only when a site explicitly asks, and allows network', () => {
    const safe = previewDocument('html', '<p>Plain</p>');
    expect(safe).not.toContain("script-src 'unsafe-inline'");
    expect(safe).toContain("script-src 'none'");
    expect(safe).toContain('connect-src *');
    expect(safe).not.toContain('data-atlas-preview-error');
    const sitePage = previewDocument('html', '<img src="https://example.com/a.png"><script>window.x = 1</script><p>Site</p>', { allowScripts: true });
    expect(sitePage).toContain("script-src * 'unsafe-inline'");
    expect(sitePage).toContain('default-src * data: blob:');
    expect(sitePage).toContain('connect-src * http: https: ws: wss:');
    expect(sitePage).toContain('data-atlas-preview-error');
  });
});

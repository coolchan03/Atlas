import { buildArtifactHtml, buildSiteHtml, buildSitePages, escapeHtml, sitePages } from '../../../src/deliverables/htmlExport';
import { createArtifact } from '../../../src/deliverables/artifacts';

const NOW = 1_700_000_000_000;

it('escapes every HTML-sensitive character', () => {
  expect(escapeHtml(`<script>alert("x")</script> & 'quote'`)).toBe('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;quote&#39;');
  expect(escapeHtml(null)).toBe('');
});

it('exports safe standalone HTML for all artifact kinds', () => {
  const doc = createArtifact('doc', '<Unsafe>', { now: NOW, id: 'd1' });
  if (doc.kind !== 'doc') throw new Error('kind');
  doc.blocks[0].text = '<img src=x onerror=alert(1)>';
  const html = buildArtifactHtml(doc);
  expect(html).toContain('Content-Security-Policy');
  expect(html).toContain("default-src 'none'");
  expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  expect(html).toContain('&lt;Unsafe&gt;');
  expect(html).not.toContain('<img src=x');
  expect(html).not.toContain('<script>');

  const sheet = createArtifact('sheet', 'Sheet', { now: NOW, id: 's1' });
  if (sheet.kind !== 'sheet') throw new Error('kind');
  sheet.rows = [['<b>A</b>', 'B'], ['1', '2']];
  const sheetHtml = buildArtifactHtml(sheet);
  expect(sheetHtml).toContain('<th>&lt;b&gt;A&lt;/b&gt;</th>');
  expect(sheetHtml).toContain('<td>1</td>');

  const slides = createArtifact('slides', 'Deck', { now: NOW, id: 'sl1' });
  if (slides.kind !== 'slides') throw new Error('kind');
  slides.slides[0].title = 'T<script>';
  slides.slides[0].bullets = ['One', 'Two & three'];
  const slidesHtml = buildArtifactHtml(slides);
  expect(slidesHtml).toContain('T&lt;script&gt;');
  expect(slidesHtml).toContain('<li>Two &amp; three</li>');

  const dash = createArtifact('dashboard', 'KPIs', { now: NOW, id: 'da1' });
  if (dash.kind !== 'dashboard') throw new Error('kind');
  dash.metrics[0].label = '<Metric>';
  dash.metrics[0].value = '42';
  dash.metrics[0].unit = '€';
  const dashHtml = buildArtifactHtml(dash);
  expect(dashHtml).toContain('&lt;Metric&gt;');
  expect(dashHtml).toContain('42');
  expect(dashHtml).toContain('€');
});

it('builds safe multi-page sites with unique slugs and no user-controlled file names', () => {
  const a = createArtifact('doc', 'same title', { now: NOW, id: 'p1' });
  const b = createArtifact('doc', '../../etc/passwd', { now: NOW, id: 'p2' });
  const c = createArtifact('doc', 'same title', { now: NOW, id: 'p3' });
  expect(sitePages([a, b, c]).map((page) => page.file)).toEqual(['same-title.html', 'etc-passwd.html', 'same-title-2.html']);
  const pages = buildSitePages({ title: 'My <Site>', artifacts: [a, b, c] });
  expect(Object.keys(pages).sort()).toEqual(['etc-passwd.html', 'index.html', 'same-title-2.html', 'same-title.html']);
  expect(pages['index.html']).toContain('My &lt;Site&gt;');
  expect(pages['index.html']).toContain('href="same-title.html"');
  expect(pages['index.html']).toContain('href="same-title-2.html"');
  expect(pages['index.html']).toContain('href="etc-passwd.html"');
  expect(pages['index.html']).not.toContain('href="../');
  expect(pages['index.html']).toContain('Content-Security-Policy');
  expect(Object.values(pages).every((html) => html.includes("default-src 'none'"))).toBe(true);
  const single = buildSiteHtml({ title: 'One', artifacts: [a] });
  expect(single).toContain('same title');
  expect(buildSiteHtml({ title: 'Empty', artifacts: [] })).toContain('This site has no pages yet.');
});

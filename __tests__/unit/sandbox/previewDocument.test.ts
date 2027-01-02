import { previewDocument } from '../../../src/services/sandbox/previewDocument';

describe('preview page', () => {
  it('shows HTML as written, with network requests allowed and scripts off', () => {
    const page = previewDocument('html', '<h1>Hi</h1>');
    expect(page).toMatch(/<h1>Hi<\/h1>$/);
    expect(page).toContain('default-src * data: blob:');
    expect(page).toContain('connect-src *');
    expect(page).toContain("script-src 'none'");
  });

  it('puts CSS on a sample page so the styles show', () => {
    const page = previewDocument('css', 'h1 { color: red; }');
    expect(page).toContain('<style>h1 { color: red; }</style>');
    expect(page).toContain('<h1>Heading</h1>');
  });

  it('cannot close the style tag early', () => {
    expect(previewDocument('css', 'p{}</style><script>x()</script>')).not.toContain('</style><script>');
  });

  it('shows SVG as an image with network on and no script source', () => {
    const page = previewDocument('svg', '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>');
    expect(page).toContain('data:image/svg+xml;charset=utf-8,');
    expect(page).toContain('default-src * data: blob:');
    expect(page).toContain("script-src 'none'");
    expect(page).not.toMatch(/<script/i);
  });

  it('shows Markdown, JSON and text as escaped text, with scripts off and network on', () => {
    const page = previewDocument('markdown', '# Title\n<script>alert(1)</script>');
    expect(page).toContain('# Title');
    expect(page).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(page).not.toContain('<script>alert');
    expect(page).toContain('default-src * data: blob:');
    expect(page).toContain("script-src 'none'");
    expect(previewDocument('json', '{"a":1}')).toContain('<pre>{&quot;a&quot;:1}</pre>');
    expect(previewDocument('text', 'hello')).toContain('<pre>hello</pre>');
  });
});

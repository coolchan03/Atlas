/** Bounded HTML parsing: hostile size, depth, element count and tag size fail with a clear error before parsing. */
import {
  HtmlLimitError, HTML_LIMIT_MESSAGE, parseBoundedHtml, readResponseTextCapped, sanitizeBoundedHtml,
} from '../../../../src/utils/boundedHtml';
import { parseExternalHistory } from '../../../../src/imports/externalHistory';

describe('bounded HTML sanitizer and parser', () => {
  it('keeps readable markup and removes comments, scripts and embeds before parsing', () => {
    const html = '<html><head><style>.x{color:red}</style><script>alert("x")</script></head><body><!-- hidden --><article><h1>Title</h1><p>Hello <b>world</b></p><svg><script>bad()</script></svg></article></body></html>';
    const cleaned = sanitizeBoundedHtml(html);
    expect(cleaned).toContain('<article><h1>Title</h1><p>Hello <b>world</b></p></article>');
    expect(cleaned).not.toContain('alert');
    expect(cleaned).not.toContain('hidden');
    expect(cleaned).not.toContain('svg');
    const root = parseBoundedHtml(html);
    expect(root.querySelector('article h1')?.text).toBe('Title');
    expect(root.querySelector('script')).toBeNull();
  });

  it('does not treat comparison text or unbalanced closing tags as real nesting', () => {
    const html = '<p>a &lt; b and 1 < 2</p></div><div><p>one</p><p>two</p></div><div><span>three</span></div>';
    const root = parseBoundedHtml(html, { limits: { maxDepth: 8 } });
    expect(root.text).toContain('one');
    expect(root.text).toContain('three');
    expect(parseBoundedHtml(`<p>1 < 2</p><p>${'x '.repeat(70)}</p>`, { limits: { maxDepth: 4 } }).text).toContain('1 < 2');
  });

  it('rejects oversized HTML with a clear bounded error', () => {
    const huge = `<p>${'x'.repeat(200)}</p>`;
    let caught: unknown;
    try { sanitizeBoundedHtml(huge, { maxChars: 100 }); } catch (error) { caught = error; }
    expect(caught).toBeInstanceOf(HtmlLimitError);
    expect((caught as Error).message).toBe(HTML_LIMIT_MESSAGE);
  });

  it('rejects deeply nested hostile HTML before node-html-parser runs', () => {
    const deep = `${'<div>'.repeat(80)}deep${'</div>'.repeat(80)}`;
    expect(() => parseBoundedHtml(deep, { limits: { maxDepth: 32 } })).toThrow(HTML_LIMIT_MESSAGE);
  });

  it('rejects pages with too many elements', () => {
    const many = '<span>x</span>'.repeat(20);
    expect(() => parseBoundedHtml(many, { limits: { maxElements: 10 } })).toThrow(HTML_LIMIT_MESSAGE);
  });

  it('rejects a single giant tag or attribute', () => {
    const giant = `<div data-x="${'a'.repeat(500)}">x</div>`;
    expect(() => sanitizeBoundedHtml(giant, { maxTagChars: 100 })).toThrow(/unusually large tag/);
  });

  it('handles a script or style block that is never closed without scanning its body as tags', () => {
    const html = `<p>Before</p><script>${'<div>'.repeat(500)}</script><p>After</p>`;
    const root = parseBoundedHtml(html, { limits: { maxDepth: 8 } });
    expect(root.text).toContain('Before');
    expect(root.text).toContain('After');
    const unterminated = `<p>Before</p><script>${'<div>'.repeat(500)}`;
    expect(sanitizeBoundedHtml(unterminated, { maxDepth: 8 })).toBe('<p>Before</p>');
  });

  it('rejects deeply nested Gemini history HTML through the import path', () => {
    const hostile = `${'<div>'.repeat(80)}hidden${'</div>'.repeat(80)}`;
    const raw = JSON.stringify([{ header: 'Gemini Apps', title: 'Prompted question', time: '2026-11-01T00:00:00Z', safeHtmlItem: [{ html: hostile }] }]);
    expect(() => parseExternalHistory(raw, 'gemini')).toThrow(HTML_LIMIT_MESSAGE);
  });
});

describe('capped response body reading', () => {
  function streamResponse(chunks: string[], cancel = jest.fn(async () => undefined)) {
    let at = 0;
    const encoder = new TextEncoder();
    const body = {
      getReader: () => ({
        read: async () => at < chunks.length ? { done: false, value: encoder.encode(chunks[at++]) } : { done: true },
        cancel,
        releaseLock: jest.fn(),
      }),
    };
    return { body, cancel, headers: { get: () => null }, text: async () => chunks.join('') };
  }

  it('reads small streamed and plain responses', async () => {
    const streamed = streamResponse(['<p>Hello</p>', ' world']);
    expect(await readResponseTextCapped(streamed, 100)).toBe('<p>Hello</p> world');
    expect(await readResponseTextCapped({ text: async () => 'plain text' }, 100)).toBe('plain text');
  });

  it('stops a large stream, cancels the reader and throws a clear error', async () => {
    const streamed = streamResponse(['x'.repeat(30), 'y'.repeat(30)]);
    await expect(readResponseTextCapped(streamed, 20)).rejects.toThrow(HTML_LIMIT_MESSAGE);
    expect(streamed.cancel).toHaveBeenCalled();
  });

  it('rejects a large plain response and a large declared Content-Length', async () => {
    await expect(readResponseTextCapped({ text: async () => 'x'.repeat(50) }, 20)).rejects.toThrow(HTML_LIMIT_MESSAGE);
    const declared = { headers: { get: (name: string) => name === 'content-length' ? '1000' : null }, text: async () => 'x' };
    await expect(readResponseTextCapped(declared, 20)).rejects.toThrow(HTML_LIMIT_MESSAGE);
  });
});

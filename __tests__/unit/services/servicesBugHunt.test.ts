import { parseSSEStream } from '../../../src/services/httpClientSSE';
import { decodeEntities, htmlToMarkdown, docxToMarkdown } from '../../../src/services/markdownConvert';
import { isPrivateNetworkEndpoint } from '../../../src/services/httpClientUtils';

async function sseEvents(...chunks: string[]): Promise<any[]> {
  const encoder = new TextEncoder();
  const read = jest.fn();
  chunks.forEach((chunk) => read.mockResolvedValueOnce({ done: false, value: encoder.encode(chunk) }));
  read.mockResolvedValueOnce({ done: true, value: undefined });
  const response = { body: { getReader: () => ({ read, releaseLock: jest.fn() }) } } as unknown as Response;
  const events: any[] = [];
  for await (const event of parseSSEStream(response)) events.push(event);
  return events;
}

describe('services bug hunt: SSE stream end', () => {
  it('yields the last event when the stream ends without a trailing blank line', async () => {
    const events = await sseEvents('event: message\ndata: {"text":"last"}');
    expect(events).toEqual([{ event: 'message', data: '{"text":"last"}' }]);
  });

  it('yields an event that ends on a bare data line with no newline', async () => {
    const events = await sseEvents('data: first\n\n', 'data: second');
    expect(events.map((e) => e.data)).toEqual(['first', 'second']);
  });

  it('still yields events separated by an empty line at the end', async () => {
    const events = await sseEvents('data: one\n\n');
    expect(events.map((e) => e.data)).toEqual(['one']);
  });
});

describe('services bug hunt: malformed numeric entities', () => {
  it('keeps invalid hex, decimal and surrogate entities as written instead of throwing', () => {
    expect(() => decodeEntities('&#x110000;')).not.toThrow();
    expect(decodeEntities('&#x110000;')).toBe('&#x110000;');
    expect(decodeEntities('&#99999999;')).toBe('&#99999999;');
    expect(decodeEntities('&#xD800;')).toBe('&#xD800;');
    expect(decodeEntities('&#0;')).toBe('&#0;');
    expect(decodeEntities('&#65; &#x1F600;')).toBe('A 😀');
  });

  it('reads a page with a malformed entity without failing the whole document', () => {
    const text = htmlToMarkdown('<html><body><p>Price &#99999999; and &#x110000; and &amp; more</p></body></html>');
    expect(text).toContain('Price');
    expect(text).toContain('& more');
  });

  it('reads a Word paragraph with a malformed entity without failing', () => {
    const xml = '<w:document><w:body><w:p><w:r><w:t>Hello &#x110000; world</w:t></w:r></w:p></w:body></w:document>';
    expect(docxToMarkdown(xml)).toBe('Hello &#x110000; world');
  });
});

describe('services bug hunt: private network endpoint check', () => {
  it('rejects public host names that only start with a private range prefix', () => {
    expect(isPrivateNetworkEndpoint('http://192.168.evil.example:11434')).toBe(false);
    expect(isPrivateNetworkEndpoint('http://169.254.evil.example:11434')).toBe(false);
    expect(isPrivateNetworkEndpoint('http://10.example.com:11434')).toBe(false);
  });

  it('rejects invalid dotted addresses', () => {
    expect(isPrivateNetworkEndpoint('http://192.168.999.999:11434')).toBe(false);
    expect(isPrivateNetworkEndpoint('http://10.1.2.300:11434')).toBe(false);
  });

  it('still accepts loopback and private ranges', () => {
    expect(isPrivateNetworkEndpoint('http://127.0.0.2:8080')).toBe(true);
    expect(isPrivateNetworkEndpoint('http://10.0.0.1:11434')).toBe(true);
    expect(isPrivateNetworkEndpoint('http://172.16.0.1:11434')).toBe(true);
    expect(isPrivateNetworkEndpoint('http://172.31.255.255:8080')).toBe(true);
    expect(isPrivateNetworkEndpoint('http://192.168.1.50:11434')).toBe(true);
    expect(isPrivateNetworkEndpoint('http://169.254.0.1:11434')).toBe(true);
  });

  it('rejects public ranges and non-IP hosts', () => {
    expect(isPrivateNetworkEndpoint('http://172.15.0.1:11434')).toBe(false);
    expect(isPrivateNetworkEndpoint('http://172.32.0.1:11434')).toBe(false);
    expect(isPrivateNetworkEndpoint('http://8.8.8.8:80')).toBe(false);
  });
});

import { checkPython } from '../../../src/services/sandbox/pythonCheck';
import { checkCFamily } from '../../../src/services/sandbox/cFamilyCheck';
import { checkHtml } from '../../../src/services/sandbox/markupCheck';
import { previewDocument } from '../../../src/services/sandbox/previewDocument';
import { extractPairingLink } from '../../../src/services/nearbySync/pairingLink';

describe('python check', () => {
  it('accepts a def whose parameters continue on the next line', () => {
    expect(checkPython('def f(a,\n    b):\n    return a + b\n')).toEqual([]);
  });

  it('accepts a one-line compound statement', () => {
    expect(checkPython('if x: pass\n')).toEqual([]);
  });

  it('still reports a block header with no colon', () => {
    expect(checkPython('if x\n    pass\n').map((i) => i.line)).toEqual([1]);
  });
});

describe('c-family check', () => {
  it('accepts a method header that ends with a throws clause', () => {
    expect(checkCFamily('public static void main(String[] args) throws Exception\n{\n}\n')).toEqual([]);
  });

  it('accepts an interface declaration', () => {
    expect(checkCFamily('interface Shape\n{\n}\n')).toEqual([]);
  });

  it('still reports a statement missing its semicolon', () => {
    expect(checkCFamily('int x = 5\n').map((i) => i.line)).toEqual([1]);
  });
});

describe('html check', () => {
  it('ignores less-than signs inside a script block', () => {
    expect(checkHtml('<html><body><script>if (a<b && c>d) {}</script></body></html>')).toEqual([]);
  });

  it('accepts a greater-than sign inside a quoted attribute', () => {
    expect(checkHtml('<p><a title="x>y">link</a></p>')).toEqual([]);
  });
});

describe('preview document', () => {
  it('allows network requests from an HTML preview', () => {
    const doc = previewDocument('html', '<img src="https://example.com/a.png"><p>hi</p>');
    expect(doc).toContain('Content-Security-Policy');
    expect(doc).toContain('default-src * data: blob:');
    expect(doc).toContain('connect-src *');
  });

  it('allows network requests from a CSS preview', () => {
    const doc = previewDocument('css', 'h1 { color: red; }');
    expect(doc).toContain('default-src * data: blob:');
    expect(doc).toContain('connect-src *');
  });
});

describe('pairing link', () => {
  const key = 'A'.repeat(43);
  const link = `atlas://sync?id=abcdefgh&ip=192.168.1.20&port=8765&key=${key}`;

  it('does not join the words after a line break onto the key', () => {
    expect(extractPairingLink(`${link}\nThanks for helping`)).toBe(link);
  });

  it('does not take a trailing full stop from a sentence', () => {
    expect(extractPairingLink(`Pair with ${link}.`)).toBe(link);
  });
});

import { matchingLines, parseCodeInfo, tokenizeLine } from '../../../src/components/codeView/codeInfo';

it('reads the language and file name from a code fence', () => {
  expect(parseCodeInfo('ts')).toEqual({ language: 'typescript', fileName: undefined });
  expect(parseCodeInfo('ts title=src/cart.ts')).toEqual({ language: 'typescript', fileName: 'src/cart.ts' });
  expect(parseCodeInfo('python:tools/run.py')).toEqual({ language: 'python', fileName: 'tools/run.py' });
  expect(parseCodeInfo('src/app.js')).toEqual({ language: 'javascript', fileName: 'src/app.js' });
  expect(parseCodeInfo('')).toEqual({ language: 'text' });
  expect(parseCodeInfo(undefined)).toEqual({ language: 'text' });
});

it('colours keywords, strings, numbers and comments without running anything', () => {
  const kinds = (line: string, lang: string) => tokenizeLine(line, lang).filter((t) => t.kind !== 'plain').map((t) => `${t.kind}:${t.text}`);
  expect(kinds('const total = "sum" + 42; // add', 'typescript')).toEqual(['keyword:const', 'string:"sum"', 'number:42', 'comment:// add']);
  expect(kinds('x = 1  # note', 'python')).toEqual(['number:1', 'comment:# note']);
  expect(kinds('color: #fff;', 'css')).toEqual([]);
  expect(tokenizeLine('a // b', 'typescript').map((t) => t.text).join('')).toBe('a // b');
});

it('finds the lines that contain a search, ignoring case', () => {
  expect(matchingLines(['let A = 1', 'let b = 2', 'return a'], 'a')).toEqual([1, 3]);
  expect(matchingLines(['x'], '  ')).toEqual([]);
});

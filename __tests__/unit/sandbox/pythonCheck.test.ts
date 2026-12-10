import { checkPython, pythonReport } from '../../../src/services/sandbox/pythonCheck';

describe('Python checks without running', () => {
  it('passes a clean program', () => {
    const src = 'def add(a, b):\n    return a + b\n\nprint(add(2, 3))\n';
    expect(checkPython(src)).toEqual([]);
    expect(pythonReport(src)).toMatch(/no syntax problems found/);
  });

  it('finds a missing colon on a block line, with its line number', () => {
    const issues = checkPython('x = 1\nif x > 0\n    print(x)\n');
    expect(issues).toContainEqual({ line: 2, message: 'This if line is missing its colon at the end.' });
  });

  it('finds an unclosed bracket and a string left open', () => {
    const issues = checkPython('nums = [1, 2, 3\nname = "hello\n');
    expect(issues.map((i) => i.message)).toEqual(expect.arrayContaining(['"[" is never closed.', 'A string is not closed on this line.']));
  });

  it('finds a block with no indented body', () => {
    const issues = checkPython('def run():\nprint("hi")\n');
    expect(issues).toContainEqual({ line: 1, message: 'This block has no indented body below it.' });
  });

  it('ignores brackets and colons inside strings and comments', () => {
    expect(checkPython('msg = "if ( not closed"  # a comment with ( in it\nprint(msg)\n')).toEqual([]);
  });

  it('reports a mismatched closing bracket', () => {
    expect(checkPython('x = (1, 2]\n')).toContainEqual({ line: 1, message: '"]" does not match an earlier "(".' });
  });
});

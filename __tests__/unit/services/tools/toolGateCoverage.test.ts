/**
 * Every place the app runs a model's tool call goes through runGatedTool, so the kill switch, the approval policy and the audit
 * log cannot be skipped. A new caller of executeToolCall, or of an extension's execute, has to wrap it the same way.
 */
import fs from 'fs';
import path from 'path';

function sources(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) sources(p, out); else if (/\.tsx?$/.test(e.name)) out.push(p);
  }
  return out;
}

it('runs every model tool call through the gate', () => {
  const ungated: string[] = [];
  const callers: string[] = [];
  for (const file of sources(path.join(__dirname, '../../../../src'))) {
    fs.readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      if (!/\bexecuteToolCall\(|\bext\.execute\(/.test(line) || /export (async )?function executeToolCall/.test(line)) return;
      const where = `${path.relative(path.join(__dirname, '../../../..'), file)}:${i + 1}`;
      callers.push(where);
      if (!line.includes('runGatedTool(')) ungated.push(where);
    });
  }
  expect(callers.length).toBeGreaterThanOrEqual(2);
  expect(ungated).toEqual([]);
  // Team members now run through runToolLoop (nativeMemberTurn), so count the gated runner itself too.
  const gated: string[] = [];
  for (const file of sources(path.join(__dirname, '../../../../src'))) {
    fs.readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      if (/\brunGatedTool\(/.test(line) && !/export (async )?function runGatedTool/.test(line)) gated.push(`${file}:${i + 1}`);
    });
  }
  expect(gated.length).toBeGreaterThanOrEqual(3);
});

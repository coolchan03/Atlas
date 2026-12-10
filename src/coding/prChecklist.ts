/**
 * Review before a PR: a checklist run over a unified diff. Pure. It flags things a reviewer would stop on: source
 * changed without a test, a file over 500 lines, emoji or hardcoded colours added to UI code, and console logging.
 */
export interface ChecklistResult { id: string; ok: boolean; reason: string }

const EMOJI = /\p{Extended_Pictographic}/u;
const HEX_COLOR = /['"]#[0-9a-fA-F]{3,8}['"]/;

/** Added lines (with their file) from a unified diff. */
function addedByFile(diff: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  let file = '';
  for (const line of diff.split('\n')) {
    if (line.startsWith('+++ ')) {
      file = line.slice(4).replace(/^b\//, '').trim();
      if (!out.has(file)) out.set(file, []);
    } else if (line.startsWith('+') && !line.startsWith('+++') && file) {
      out.get(file)!.push(line.slice(1));
    }
  }
  return out;
}

export function reviewDiff(diff: string, lineCounts: Record<string, number> = {}): ChecklistResult[] {
  const added = addedByFile(diff);
  const files = [...added.keys()];
  const src = files.filter((f) => /\.(tsx?|jsx?|kt|swift)$/.test(f) && !/(__tests__|\.test\.|\.spec\.)/.test(f));
  const tests = files.filter((f) => /(__tests__|\.test\.|\.spec\.)/.test(f));
  const ui = files.filter((f) => /\.tsx$/.test(f));
  const uiLines = ui.flatMap((f) => added.get(f) ?? []);
  const logLines = src.flatMap((f) => (added.get(f) ?? []).filter((l) => /console\.log\(/.test(l)));
  const tooLong = Object.entries(lineCounts).filter(([, n]) => n > 500).map(([f]) => f);

  return [
    { id: 'tests', ok: src.length === 0 || tests.length > 0, reason: 'Source changed: add or update a test.' },
    { id: 'file-size', ok: tooLong.length === 0, reason: tooLong.length ? `Over 500 lines: ${tooLong.join(', ')}` : 'Every file is 500 lines or fewer.' },
    { id: 'no-emoji-ui', ok: !uiLines.some((l) => EMOJI.test(l)), reason: 'No emoji in UI text; use the icon library.' },
    { id: 'theme-tokens', ok: !uiLines.some((l) => HEX_COLOR.test(l)), reason: 'Use colour tokens, not hardcoded hex values.' },
    { id: 'no-console', ok: logLines.length === 0, reason: 'Remove console.log from source.' },
  ];
}

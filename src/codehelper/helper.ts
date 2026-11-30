/**
 * A code helper that can check its own work: the model writes a small JavaScript program for a task, it is run in the sandbox (which cannot
 * reach the app, files or network) on the person's sample data, and when it fails the model is shown the error and tries again, twice at
 * most. The person always sees the code and the real result; nothing is presented as correct just because it ran.
 */
type Message = { role: 'system' | 'user'; content: string };

const RULES = 'The code is the BODY of a function. Read the data from the variable `input`, and finish with `return value`. Use only plain JavaScript (arrays, objects, strings, numbers, Math, Date, JSON, regular expressions). No imports, no require, no network, no files, no async, no classes needing setup. Do not print the answer: return it.';

export function writeMessages(task: string, input: string): Message[] {
  return [
    { role: 'system', content: 'You write short, correct JavaScript. Answer with one code block and then one sentence saying what it does.' },
    { role: 'user', content: [`Task: ${task.trim().slice(0, 1200)}`, input.trim() ? `Sample \`input\` (JSON):\n${input.trim().slice(0, 2000)}` : 'There is no input.', RULES].join('\n\n') },
  ];
}

export function fixMessages(task: string, code: string, problem: string): Message[] {
  return [
    { role: 'system', content: 'You fix JavaScript. Answer with the whole corrected code in one code block and then one sentence saying what was wrong.' },
    { role: 'user', content: [`Task: ${task.trim().slice(0, 1200)}`, `This code failed:\n\`\`\`js\n${code.slice(0, 6000)}\n\`\`\``, `The problem: ${problem.slice(0, 600)}`, RULES].join('\n\n') },
  ];
}

export function explainMessages(code: string): Message[] {
  return [
    { role: 'system', content: 'You explain code to someone who is not a programmer, in plain words.' },
    { role: 'user', content: `Explain what this code does, step by step, in under 120 words. Say if anything looks wrong or risky.\n\n\`\`\`js\n${code.slice(0, 6000)}\n\`\`\`` },
  ];
}

/** The code block of an answer (the first fenced block, or the whole answer when it has none), and the sentence after it. */
export function extractCode(answer: string): { code: string; note: string } | null {
  const text = answer.replace(/<think>[\s\S]*?<\/think>/g, '');
  const fenced = /```(?:javascript|js|typescript|ts)?\s*\n([\s\S]*?)```/i.exec(text);
  const code = (fenced ? fenced[1] : /\b(return|const|let|var|function)\b/.test(text) ? text : '').trim();
  if (!code) return null;
  const note = fenced ? text.slice((fenced.index ?? 0) + fenced[0].length).trim().split('\n')[0] : '';
  return { code, note: note.slice(0, 300) };
}

/** Input text as data: valid JSON is used as it is, anything else is passed as a plain string. */
export function parseInput(text: string): { value: unknown } | { error: string } {
  if (!text.trim()) return { value: undefined };
  try { return { value: JSON.parse(text) }; } catch { return { value: text }; }
}

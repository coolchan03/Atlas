/** Which next messages fit an answer: code gets code questions, a table gets a summary, long prose gets cut down. Pure. */
export interface Suggestion { id: string; label: string; send: string }

const s = (id: string, label: string, send: string): Suggestion => ({ id, label, send });
const SHORTER = s('shorter', 'Shorter', 'Rewrite your last answer, shorter.');
const MORE = s('more', 'More detail', 'Rewrite your last answer with more detail.');

export function replySuggestions(answer: string): Suggestion[] {
  const text = answer.trim();
  if (text.length < 80) return [];
  if (text.includes('```')) return [s('explain-code', 'Explain the code', 'Explain that code step by step, in plain words.'), s('check-code', 'Check for bugs', 'Check that code for bugs and edge cases, then give the corrected version.'), SHORTER];
  if (/^\s*\|.*\|\s*$/m.test(text)) return [s('takeaways', 'Key takeaways', 'What are the key takeaways from that table?'), MORE, SHORTER];
  if (text.length > 900) return [SHORTER, s('key-points', 'Key points', 'Give the key points of your last answer as a short list.'), s('steps', 'Step by step', 'Turn your last answer into numbered steps I can follow.')];
  return [MORE, s('example', 'Give an example', 'Give one concrete example of that.'), s('simpler', 'Simpler words', 'Rewrite your last answer in simpler words.')];
}

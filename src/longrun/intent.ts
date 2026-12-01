/**
 * Does a chat message ask for a job that is really a Long run: one task over a folder or a great many documents? Pure, so it is tested
 * without a phone. It is deliberately narrow: a question about one file, or a pasted text, stays an ordinary chat.
 */
const TASK = /\b(summari[sz]e|summary|simplif\w*|plain english|explain|go through|read through|review|extract|list|compare|analy[sz]e)\b/i;
const FOLDER = /\b(folder|directory)\b/i;
const MANY = /\b(all|every|each|hundreds|dozens|a ton|loads|lots|many|thousands)\b[^.\n]{0,40}\b(files|documents|docs|cases|laws|statutes|rulings|contracts|pdfs|papers|reports)\b/i;

export function wantsLongRun(message: string): boolean {
  const text = message.trim();
  if (text.length < 20 || !TASK.test(text)) return false;
  return FOLDER.test(text) || MANY.test(text);
}

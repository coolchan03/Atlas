/**
 * Reads one chat back from a file the app exported: the Markdown copy (a "# Title" heading, then "### You" or "### Atlas"
 * turns) or the plain-text copy (a title line, then "You:" and "Atlas:" turns). Pure: the text is passed in.
 * Dates are not kept: the store stamps each imported message with the time it was imported.
 */

export interface ImportedTurn { role: 'user' | 'assistant'; content: string }
export interface ImportedChat { title: string; turns: ImportedTurn[] }

/** The most text a chat file may hold. A larger file is refused rather than read into memory. */
export const CHAT_FILE_LIMIT = 2_000_000;

const MD_TURN = /^### (You|Atlas)(?:, .*)?$/;
const PLAIN_TURN = /^(You|Atlas): ?(.*)$/;

export function parseChatFile(text: string): ImportedChat {
  if (text.length > CHAT_FILE_LIMIT) throw new Error('That file is too large to be a chat.');
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const first = lines.find(l => l.trim()) ?? '';
  const chat = first.startsWith('# ') ? parseMarkdown(lines) : parsePlain(lines);
  if (chat.turns.length === 0) throw new Error('No chat turns were found in that file. Choose a chat exported from Atlantis.');
  return chat;
}

function parseMarkdown(lines: string[]): ImportedChat {
  const title = lines.find(l => l.startsWith('# '))!.slice(2).trim() || 'Imported chat';
  const turns: ImportedTurn[] = [];
  let role: ImportedTurn['role'] | null = null;
  let body: string[] = [];
  const flush = () => {
    if (role) turns.push({ role, content: body.join('\n').trim() });
    body = [];
  };
  for (const line of lines) {
    const turn = MD_TURN.exec(line);
    if (turn) { flush(); role = turn[1] === 'You' ? 'user' : 'assistant'; continue; }
    if (role) body.push(line);
  }
  flush();
  return { title, turns: turns.filter(t => t.content) };
}

function parsePlain(lines: string[]): ImportedChat {
  const titleIndex = lines.findIndex(l => l.trim());
  // A file with no title line starts straight at its first turn. That turn must not become the title.
  const hasTitle = titleIndex >= 0 && !PLAIN_TURN.test(lines[titleIndex]);
  const title = hasTitle ? lines[titleIndex].trim() : 'Imported chat';
  const turns: ImportedTurn[] = [];
  let role: ImportedTurn['role'] | null = null;
  let body: string[] = [];
  const flush = () => {
    if (role) turns.push({ role, content: body.join('\n').trim() });
    body = [];
  };
  for (const line of lines.slice(hasTitle ? titleIndex + 1 : Math.max(titleIndex, 0))) {
    const turn = PLAIN_TURN.exec(line);
    if (turn) { flush(); role = turn[1] === 'You' ? 'user' : 'assistant'; body = [turn[2]]; continue; }
    if (role) body.push(line);
  }
  flush();
  return { title, turns: turns.filter(t => t.content) };
}

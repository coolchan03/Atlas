/**
 * A chat, or every chat in a project, as one clean document: Markdown text with each turn dated and the sources
 * each reply was written from listed under it. The Word file reuses docxExport, so the same markdown is the
 * single source for both formats. Nothing here leaves the phone.
 */
import type { Conversation, Message } from '../types';
import { writeDocx } from './docxExport';
import { chooseDocumentLook } from './documentLook';

const isShareable = (m: Message): boolean => (m.role === 'user' || m.role === 'assistant') && !m.isSystemInfo && m.content.trim().length > 0;

/** The calendar date (UTC, so the text is the same on every phone) of a message timestamp or ISO string. */
export function isoDay(value: number | string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'unknown date' : date.toISOString().slice(0, 10);
}

/** The sources a reply was written from, as Markdown list lines. Empty for turns with none. */
export function sourceLinesFor(message: Message): string[] {
  return (message.generationMeta?.sources ?? []).map((s, i) => {
    const file = s.file?.name ? ` (${s.file.name})` : '';
    return `- [${i + 1}] ${s.title || 'Untitled source'}${file}`;
  });
}

/** One chat as Markdown: a dated heading, then each turn with its date and its sources. */
export function chatDocumentMarkdown(conversation: Pick<Conversation, 'title' | 'messages' | 'createdAt'>): string {
  const title = conversation.title.trim() || 'Chat';
  const turns = conversation.messages.filter(isShareable).map((m) => {
    const who = m.role === 'user' ? 'You' : 'Atlantis';
    const sources = sourceLinesFor(m);
    const sourceBlock = sources.length ? `\n\n**Sources**\n\n${sources.join('\n')}` : '';
    return `### ${who}, ${isoDay(m.timestamp)}\n\n${m.content.trim()}${sourceBlock}`;
  });
  return `# ${title}\n\nStarted ${isoDay(conversation.createdAt)}.\n\n${turns.join('\n\n')}\n`;
}

/** Several chats under one project heading, each chat as its own section. */
export function projectDocumentMarkdown(projectName: string, conversations: Array<Pick<Conversation, 'title' | 'messages' | 'createdAt'>>): string {
  const sections = conversations
    .map((c) => chatDocumentMarkdown(c).replace(/^# /, '## '))
    .join('\n');
  return `# ${projectName.trim() || 'Project'}\n\n${sections}`;
}

/** Asks for a look, then writes the markdown as a Word file in the app cache. Null when the person cancels the look choice. */
export async function chooseAndWriteWordDocument(title: string, markdown: string): Promise<string | null> {
  const look = await chooseDocumentLook();
  if (!look) return null;
  return writeDocx(title, markdown, look);
}

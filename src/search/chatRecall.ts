/**
 * Lets the model search the person's earlier chats, so it can pick up past work without being told again.
 * Locked, private and PIN-protected chats, and chats in locked projects, are never searched (same rule as Search).
 */
import type { ToolDefinition } from '../services/tools/types';
import { canSearchChat, type SearchData } from './searchIndex';

type Chat = SearchData['conversations'][number];
export interface RecallHit { chatId: string; title: string; when: string; score: number; excerpts: string[] }

const STOP = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'what', 'when', 'did', 'was', 'were', 'about', 'from', 'have', 'you', 'our', 'we', 'my', 'a', 'an', 'to', 'of', 'in', 'on', 'is', 'it', 'i']);
const SPAN = 160;

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
/** Trims common endings so "pricing" also finds "price" and "invoices" finds "invoice". */
const stem = (w: string): string => (w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '') : w);
export const queryWords = (q: string): string[] => [...new Set(norm(q).split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !STOP.has(w)).map(stem))];

function excerpt(text: string, at: number): string {
  const start = Math.max(0, at - SPAN);
  const end = Math.min(text.length, at + SPAN);
  return `${start > 0 ? '...' : ''}${text.slice(start, end).replace(/\s+/g, ' ').trim()}${end < text.length ? '...' : ''}`;
}

function scoreChat(c: Chat, words: string[]): RecallHit | null {
  const found = new Set<string>();
  const candidates: { hits: number; text: string }[] = [];
  for (const m of c.messages) {
    if (m.isSystemInfo || (m.role !== 'user' && m.role !== 'assistant')) continue;
    const low = norm(m.content);
    const hits = words.filter((w) => low.includes(w));
    if (!hits.length) continue;
    hits.forEach((w) => found.add(w));
    candidates.push({ hits: hits.length, text: `${m.role === 'user' ? 'You' : 'Atlantis'}: ${excerpt(m.content, low.indexOf(hits[0]))}` });
  }
  const inTitle = words.filter((w) => norm(c.title).includes(w)).length;
  if (found.size + inTitle < Math.min(2, words.length)) return null;
  // The messages that match the most words, kept in the order they were said.
  const best = candidates.map((x, i) => ({ ...x, i })).sort((a, b) => b.hits - a.hits || a.i - b.i).slice(0, 3).sort((a, b) => a.i - b.i);
  return { chatId: c.id, title: c.title, when: (c.updatedAt ?? '').slice(0, 10), score: found.size * 2 + inTitle * 3, excerpts: best.map((x) => x.text) };
}

/** Best-matching earlier chats, most relevant first, then newest. */
export function recallChats(query: string, data: Pick<SearchData, 'conversations' | 'projects'>, opts: { excludeId?: string; limit?: number } = {}): RecallHit[] {
  const words = queryWords(query);
  if (!words.length) return [];
  return data.conversations
    .filter((c) => c.id !== opts.excludeId && canSearchChat(c, data.projects))
    .map((c) => scoreChat(c, words))
    .filter((h): h is RecallHit => !!h)
    .sort((a, b) => b.score - a.score || b.when.localeCompare(a.when))
    .slice(0, Math.min(Math.max(opts.limit ?? 5, 1), 10));
}

export function recallText(query: string, hits: RecallHit[]): string {
  if (!hits.length) return `No earlier chat mentions "${query}". Try other words, or ask the user.`;
  return hits.map((h, i) => [`${i + 1}. "${h.title}"${h.when ? ` (${h.when})` : ''}`, ...h.excerpts.map((e) => `   ${e}`)].join('\n')).join('\n\n');
}

export function runSearchChatsTool(args: Record<string, unknown>, conversationId?: string): string {
  const query = typeof args.query === 'string' ? args.query.trim() : '';
  if (!query) throw new Error('Say what to look for in earlier chats.');
  const chats = require('../stores/chatStore').useChatStore.getState().conversations;
  const projects = require('../stores/projectStore').useProjectStore.getState().projects;
  return recallText(query, recallChats(query, { conversations: chats, projects }, { excludeId: conversationId, limit: Number(args.limit) || 5 }));
}

export const SEARCH_CHATS_TOOL_SPECS: ToolDefinition[] = [{
  id: 'search_chats',
  name: 'search_chats',
  displayName: 'Search earlier chats',
  description: 'Search the user\'s earlier chats on this device for past work, decisions or details, when the user refers to something from before ("the plan we made", "that script") or you need context you do not have. Returns chat titles, dates and short excerpts. Locked and private chats are never searched.',
  icon: 'search',
  parameters: {
    query: { type: 'string', description: 'A few distinctive words to look for: names, topics, file names', required: true },
    limit: { type: 'number', description: 'How many chats to return, 1 to 10 (default 5)' },
  },
}];

/**
 * "Ask about this" for one part of a reply: a code block, a preview's source or a chart's numbers. Only that part goes into
 * the message box of the open chat, as a quote in front of what is already typed, and nothing is sent until the person
 * sends it. Opening, expanding or copying a widget never calls a model; only the question the person sends does.
 */
import { useChatStore } from '../stores/chatStore';
import { useQuoteDraft } from '../utils/quoteDraft';
import type { ChartSpec } from '../study/chart';

export const MAX_ASK_LINES = 80;

/** A code block as a fenced quote, cut to its first lines when long, with a note saying how much was left out. */
export function codeForAsk(code: string, language = '', max = MAX_ASK_LINES): string {
  const lines = code.replace(/\s+$/, '').split('\n');
  if (!lines.join('').trim()) return '';
  const kept = lines.slice(0, max);
  const note = lines.length > max ? `\n(The first ${max} of ${lines.length} lines.)` : '';
  return `\`\`\`${language}\n${kept.join('\n')}\n\`\`\`${note}\n\n`;
}

/** A chart's title and numbers as a short table, so a question about it carries the data and not the picture. */
export function chartForAsk(spec: Pick<ChartSpec, 'title' | 'labels' | 'values' | 'series'>): string {
  const series = spec.series ?? [{ name: spec.title || 'Value', values: spec.values ?? [] }];
  const head = `| | ${series.map((s) => s.name).join(' | ')} |`;
  const rule = `|${'---|'.repeat(series.length + 1)}`;
  const rows = spec.labels.map((l, i) => `| ${l} | ${series.map((s) => s.values[i] ?? '').join(' | ')} |`);
  const heading = spec.title ? `Chart: ${spec.title}\n\n` : '';
  return `${heading}${[head, rule, ...rows].join('\n')}\n\n`;
}

/** True where a question can go to a chat: the chat screen is showing and has a conversation open. */
export function canAskHere(): boolean {
  // Read lazily: the navigation container is not there in every place a reply is drawn (tests, previews).
  let route: string | undefined;
  try {
    const { navigationRef } = require('../utils/navigationRef');
    route = navigationRef.isReady() ? navigationRef.getCurrentRoute?.()?.name : undefined;
  } catch { route = undefined; }
  return route === 'Chat' && !!useChatStore.getState().activeConversationId;
}

/** Puts the part into the open chat's message box. Returns false (and changes nothing) where there is no chat to ask in. */
export function askAbout(part: string): boolean {
  const id = useChatStore.getState().activeConversationId;
  if (!part || !id || !canAskHere()) return false;
  useQuoteDraft.getState().set(part, id);
  return true;
}

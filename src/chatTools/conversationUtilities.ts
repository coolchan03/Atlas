/** Conversation utilities: message bookmarks, attachment search, format-aware copy, find/replace, paste-as-file, one-message model override. */
export interface MessageBookmark { messageId: string; conversationId: string; label: string; at: number }

export function toggleBookmark(bookmarks: MessageBookmark[], bookmark: MessageBookmark): MessageBookmark[] {
  const exists = bookmarks.some((b) => b.messageId === bookmark.messageId && b.conversationId === bookmark.conversationId);
  return exists
    ? bookmarks.filter((b) => !(b.messageId === bookmark.messageId && b.conversationId === bookmark.conversationId))
    : [...bookmarks, bookmark];
}

export interface SearchableAttachment { id: string; name: string; mimeType?: string; text?: string }
export function searchAttachments(files: SearchableAttachment[], query: string): SearchableAttachment[] {
  const q = query.trim().toLowerCase();
  if (!q) return files;
  return files.filter((f) => `${f.name} ${f.mimeType ?? ''} ${f.text ?? ''}`.toLowerCase().includes(q));
}

export type CopyFormat = 'plain' | 'markdown' | 'html';
export function copyInFormat(markdown: string, format: CopyFormat): string {
  const text = markdown ?? '';
  if (format === 'plain') return text.replace(/[*_`>#]+/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\n{3,}/g, '\n\n').trim();
  if (format === 'html') {
    const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return escaped.replace(/^### (.+)$/gm, '<h3>$1</h3>').replace(/^## (.+)$/gm, '<h2>$1</h2>').replace(/^# (.+)$/gm, '<h1>$1</h1>')
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>').replace(/\n/g, '<br>');
  }
  return text;
}

// eslint-disable-next-line max-params -- text, find, replace and options read in call order.
export function findAndReplace(text: string, find: string, replace: string, options: { all?: boolean; caseSensitive?: boolean } = {}): { text: string; count: number } {
  if (!find) return { text, count: 0 };
  const escaped = find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(escaped, options.caseSensitive ? 'g' : 'gi');
  let count = 0;
  const next = text.replace(re, (match) => {
    if (options.all === false && count > 0) return match;
    count += 1;
    return replace;
  });
  if (options.all === false) {
    let seen = 0;
    count = 0;
    const limited = text.replace(re, (match) => { if (seen++ === 0) { count = 1; return replace; } return match; });
    return { text: limited, count };
  }
  return { text: next, count };
}

export function pasteAsFile(input: { text: string; now?: number }): { name: string; text: string; mimeType: string } | null {
  const text = input.text.trim();
  if (!text) return null;
  const firstLine = text.split('\n')[0].trim().replace(/[^\p{L}\p{N} _-]+/gu, '').slice(0, 30).trim();
  const stamp = (input.now ?? Date.now()).toString(36);
  return { name: `${firstLine || 'pasted-text'}-${stamp}.txt`, text, mimeType: 'text/plain' };
}

export interface MessageModelOverride { messageId: string; modelId: string }
export function setMessageOverride(overrides: Record<string, string>, messageId: string, modelId?: string): Record<string, string> {
  const next = { ...overrides };
  if (!modelId) delete next[messageId]; else next[messageId] = modelId;
  return next;
}

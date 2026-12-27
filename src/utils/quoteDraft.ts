import { create } from 'zustand';

/** A reply's start as a quote to put in front of a question ("> line" for each line, then a blank line). */
export function quoteForAsk(text: string, max = 400): string {
  const clean = text.trim();
  if (!clean) return '';
  const cut = clean.length > max ? `${clean.slice(0, max).replace(/\s+\S*$/, '')}…` : clean;
  return `${cut.split('\n').map((l) => '> '.concat(String(l)).trimEnd()).join('\n')}\n\n`;
}

/** The quote waiting to be put in the message box; the box takes it and clears it. */
interface QuoteDraft {
  text: string;
  conversationId: string | null;
  set: (text: string, conversationId?: string | null) => void;
  take: (conversationId?: string | null) => string;
}
export const useQuoteDraft = create<QuoteDraft>((set, get) => ({
  text: '', conversationId: null,
  set: (text, conversationId = null) => set({ text, conversationId }),
  take: (conversationId = null) => {
    const draft = get();
    // A box in another chat must not steal or clear the quote that belongs to this chat.
    if (draft.conversationId !== conversationId) return '';
    set({ text: '', conversationId: null });
    return draft.text;
  },
}));

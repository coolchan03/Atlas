/**
 * Feedback on a reply ("Too long", "Wrong", "Wrong tone") is kept for review. Nothing changes when it is saved: an item
 * becomes a rule only when the person approves it in Approvals, and a rejected item is kept out of the rules for good.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { localUniqueId } from '../utils/uniqueId';
import { isGlobalPersonalChat } from './tools/chatPrivacy';

export type FeedbackKind = 'too_long' | 'wrong' | 'wrong_tone';
export type FeedbackStatus = 'pending' | 'approved' | 'rejected';

export const FEEDBACK_LABELS: Record<FeedbackKind, string> = { too_long: 'Too long', wrong: 'Wrong', wrong_tone: 'Wrong tone' };

/** The rule an approved item adds. One per kind, so approving the same kind twice adds it once. */
export const FEEDBACK_RULES: Record<FeedbackKind, string> = {
  too_long: 'Keep replies shorter unless the person asks for detail.',
  wrong: 'Check facts and figures against the sources before answering.',
  wrong_tone: 'Match the tone the person asks for.',
};

export interface ReplyFeedbackItem {
  id: string;
  kind: FeedbackKind;
  messageId: string;
  /** Used to keep private, protected and project replies out of global feedback memory. */
  conversationId?: string;
  /** The start of the reply, so the reviewer can tell which reply it was. */
  excerpt: string;
  createdAt: number;
  status: FeedbackStatus;
}

const MAX_ITEMS = 100;
const EXCERPT_CHARS = 160;

interface ReplyFeedbackState {
  items: ReplyFeedbackItem[];
  /** Rules the person approved. Nothing reads them until they are in the list. */
  rules: string[];
  submit: (input: { kind: FeedbackKind; messageId: string; reply: string; conversationId: string }) => string | null;
  approve: (id: string) => void;
  reject: (id: string) => void;
  forgetChat: (conversationId: string) => void;
  clearOutOfScope: () => void;
}

export function persistentReplyFeedbackItems(items: ReplyFeedbackItem[]): ReplyFeedbackItem[] {
  return items.filter((item) => !!item.conversationId && isGlobalPersonalChat(item.conversationId));
}

const setStatus = (items: ReplyFeedbackItem[], id: string, status: FeedbackStatus): ReplyFeedbackItem[] =>
  items.map((item) => (item.id === id ? { ...item, status } : item));

export const useReplyFeedback = create<ReplyFeedbackState>()(persist((set, get) => ({
  items: [],
  rules: [],
  submit: ({ kind, messageId, reply, conversationId }) => {
    if (!isGlobalPersonalChat(conversationId)) return null;
    const id = localUniqueId('feedback');
    const excerpt = reply.replace(/\s+/g, ' ').trim().slice(0, EXCERPT_CHARS);
    const item: ReplyFeedbackItem = { id, kind, messageId, conversationId, excerpt, createdAt: Date.now(), status: 'pending' };
    set((s) => ({ items: [item, ...s.items].slice(0, MAX_ITEMS) }));
    return id;
  },
  approve: (id) => {
    const item = get().items.find((x) => x.id === id);
    if (!item || item.status !== 'pending') return;
    const rule = FEEDBACK_RULES[item.kind];
    set((s) => ({ items: setStatus(s.items, id, 'approved'), rules: s.rules.includes(rule) ? s.rules : [...s.rules, rule] }));
  },
  reject: (id) => {
    const item = get().items.find((x) => x.id === id);
    if (!item || item.status !== 'pending') return;
    set((s) => ({ items: setStatus(s.items, id, 'rejected') }));
  },
  forgetChat: (conversationId) => set((s) => ({ items: s.items.filter((item) => item.conversationId !== conversationId) })),
  // Remove pre-scope feedback records, whose conversation owner is unknowable.
  clearOutOfScope: () => set((s) => ({ items: s.items.filter((item) => !!item.conversationId) })),
}), {
  name: 'atlas-reply-feedback',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ items: persistentReplyFeedbackItems(s.items), rules: s.rules }),
  onRehydrateStorage: () => (state) => state?.clearOutOfScope(),
}));

/** The prompt block for approved rules, or '' when none are approved. */
export function replyRulesNote(rules: string[]): string {
  if (rules.length === 0) return '';
  return ['', '', 'REPLY RULES (approved by the person):', ...rules.map((rule) => `- ${rule}`)].join('\n');
}

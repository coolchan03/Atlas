/**
 * Code review by a team: the coding chat's last files go to the Code deep dive team, and the team's fix list comes back
 * to the same coding chat. Text is only put in a message box; the person reads it and presses send both ways.
 */
import { create } from 'zustand';
import { useChatStore } from '../stores/chatStore';
import { openTeamChat, teamForPreset } from '../teams/teamChat';

export const REVIEW_TEAM_PRESET = 'code-deep-dive';
const MAX_REVIEW_CHARS = 40_000;

interface Draft { text: string; nonce: number }

interface HandoffState {
  /** Text waiting to be put in a chat's message box, by chat id. */
  drafts: Record<string, Draft>;
  /** The coding chat each review chat came from. */
  origin: Record<string, string>;
  offer: (chatId: string, text: string) => void;
}

export const useReviewHandoff = create<HandoffState>()((set) => ({
  drafts: {},
  origin: {},
  offer: (chatId, text) => set((s) => ({ drafts: { ...s.drafts, [chatId]: { text, nonce: Date.now() } } })),
}));

/** The request the team reads: each file by path, cut with a note when they are too large to send whole. Pure. */
export function reviewRequestText(files: { path: string; content: string }[]): string {
  const body = files.map((f) => `File: ${f.path}\n\`\`\`\n${f.content}\n\`\`\``).join('\n\n');
  const cut = body.length > MAX_REVIEW_CHARS ? `${body.slice(0, MAX_REVIEW_CHARS)}\n\n[The rest was left out because it is too long to send in one message.]` : body;
  return `Review this code and end with a numbered list of fixes, each with the file it belongs to.\n\n${cut}`;
}

type Opened = { chatId: string } | { reason: string };

/** Opens a new chat with the review team, with the files waiting in its message box. */
export function startTeamReview(codingChatId: string, files: { path: string; content: string }[]): Opened {
  const projectId = useChatStore.getState().conversations.find((c) => c.id === codingChatId)?.projectId;
  const teamId = teamForPreset(REVIEW_TEAM_PRESET, projectId);
  const opened = teamId ? openTeamChat(teamId, projectId) : { reason: 'The review team could not be made.' };
  if (!('id' in opened)) return opened;
  useReviewHandoff.setState((s) => ({ origin: { ...s.origin, [opened.id]: codingChatId } }));
  useReviewHandoff.getState().offer(opened.id, reviewRequestText(files));
  return { chatId: opened.id };
}

/** The team's last answer in a review chat, or '' when there is none yet. */
export function reviewAnswer(chatId: string): string {
  const chat = useChatStore.getState().conversations.find((c) => c.id === chatId);
  const last = [...(chat?.messages ?? [])].reverse().find((m) => m.role === 'assistant' && m.content.trim() && !m.isThinking);
  return last?.content.trim() ?? '';
}

/** Puts the fix list in the coding chat's message box and returns that chat's id. */
export function sendFixesToCoder(reviewChatId: string): string | null {
  const codingChatId = useReviewHandoff.getState().origin[reviewChatId];
  const answer = reviewAnswer(reviewChatId);
  if (!codingChatId || !answer) return null;
  useReviewHandoff.getState().offer(codingChatId, `Apply these review fixes, then test the files in the sandbox again:\n\n${answer}`);
  return codingChatId;
}

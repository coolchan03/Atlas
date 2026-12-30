/**
 * Built-in slash commands typed in the message box, the kind coding and chat assistants have: they act on the chat, or turn
 * into a ready message. A tool or skill with the same name wins, so nothing a person already types changes meaning.
 */
import { Clipboard } from 'react-native';
import { calledSlashTool } from '../services/tools/slashCommands';
import { calledSkill } from '../skills/selectSkills';
import { chatSkills } from '../skills/agentSkills';
import { useChatStore } from '../stores/chatStore';
import { useAppStore } from '../stores/appStore';
import { useProjectStore } from '../stores/projectStore';
import { contextCompactionService } from '../services/contextCompaction';
import { saveMarkdown, safeFileName } from '../study/exportFiles';
import { branchChatFromMessage } from '../services/chatBranches';
import { stripControlTokens } from '../utils/messageContent';
import type { Conversation } from '../types';

export type CommandResult =
  | { note: string | Promise<string> }
  | { send: string }
  | { draft: string };

interface Command { name: string; hint: string; run: (arg: string, chat: Conversation | undefined) => CommandResult }

const spoken = (chat?: Conversation) => (chat?.messages ?? [])
  .filter((m) => (m.role === 'user' || m.role === 'assistant') && !m.isSystemInfo)
  .map((m) => ({ role: m.role, text: stripControlTokens(m.content).trim() }))
  .filter((m) => m.text);

const lastReply = (chat?: Conversation) => spoken(chat).reverse().find((m) => m.role === 'assistant')?.text ?? '';

/** The whole chat as Markdown. */
export const chatMarkdown = (chat: Conversation): string =>
  `# ${chat.title}\n\n${spoken(chat).map((m) => `**${m.role === 'user' ? 'You' : 'Assistant'}:**\n\n${m.text}`).join('\n\n---\n\n')}\n`;

const copy = (text: string, done: string, empty: string): CommandResult => {
  if (!text) return { note: empty };
  Clipboard.setString(text);
  return { note: done };
};

function status(chat?: Conversation): string {
  const { downloadedModels, activeModelId } = useAppStore.getState();
  const modelId = chat?.modelId ?? activeModelId;
  const model = downloadedModels.find((m) => m.id === modelId)?.name ?? modelId ?? 'none chosen';
  const turns = spoken(chat);
  const chars = turns.reduce((n, m) => n + m.text.length, 0);
  const project = chat?.projectId ? useProjectStore.getState().getProject(chat.projectId)?.name : undefined;
  return [`Model: ${model}`, `${turns.length} messages, about ${Math.round(chars / 4)} tokens of text`,
    chat?.compactionSummary ? 'Older turns are summarized' : 'Nothing summarized yet', ...(project ? [`Project: ${project}`] : []), ''].join('. ').trim();
}

/** Every chat that is not private or locked, as one Markdown document. */
function allChats(): Conversation[] {
  const projects = useProjectStore.getState();
  return useChatStore.getState().conversations.filter((c) => !c.isPrivate && !c.pinVerifier && !c.protectedBlob
    && !(c.projectId && projects.getProject(c.projectId)?.pinVerifier) && spoken(c).length);
}
const saveAll = (): CommandResult => {
  const chats = allChats();
  if (!chats.length) return { note: 'There are no chats to save.' };
  const name = `all-chats-${new Date().toISOString().slice(0, 10)}.md`;
  return { note: saveMarkdown(name, chats.map(chatMarkdown).join('\n\n')).then((where) => (where ? `Saved ${chats.length} ${chats.length === 1 ? 'chat' : 'chats'} to ${where}.` : 'Not saved.')) };
};

/** The questions asked in this chat, numbered, to find one again. */
const outline = (chat?: Conversation) => spoken(chat).filter((m) => m.role === 'user')
  .map((m, i) => `${i + 1}. ${m.text.split('\n')[0].slice(0, 80)}`).join('\n') || 'No questions asked yet.';

async function duplicate(chat: Conversation): Promise<string> {
  const id = await branchChatFromMessage(chat.id, chat.messages[chat.messages.length - 1].id);
  useChatStore.getState().renameConversation(id, `${chat.title} (copy)`);
  return 'Made a copy of the text. Find it under Chats.';
}

const withChat = (chat: Conversation | undefined, act: (c: Conversation) => CommandResult): CommandResult =>
  (chat ? act(chat) : { note: 'Send a message first.' });

/** Commands that send a ready message. `%` is what was typed after the command. */
const ASKS: Array<[name: string, hint: string, message: string, needs?: string]> = [
  ['plan', 'Plan before doing', 'Make a short numbered plan for this first. Do not carry it out or change anything until I say so.\n\n%', 'what to plan'],
  ['explain', 'Explain simply', 'Explain this in plain words, with one example.\n\n%', 'what to explain'],
  ['summarize', 'Summarize the chat', 'Summarize this chat so far: what was decided, what is open and what comes next. %'],
  ['todos', 'List the action items', 'List the action items from this chat as a checklist, with owner and date where one was given. %'],
  ['verify', 'Check the last answer', 'Check your last answer. Point out anything wrong, unsupported or missing, then give the corrected version. %'],
  ['shorter', 'Make the answer shorter', 'Rewrite your last answer, shorter. %'],
  ['longer', 'Make the answer longer', 'Rewrite your last answer with more detail. %'],
  ['simpler', 'Make the answer simpler', 'Rewrite your last answer in simpler words. %'],
];

export const CHAT_COMMANDS: Command[] = [
  { name: 'help', hint: 'List the commands', run: () => ({ note: CHAT_COMMANDS.map((c) => `/${c.name}: ${c.hint}`).join('\n') }) },
  { name: 'export', hint: 'Copy the whole chat', run: (_a, chat) => withChat(chat, (c) => copy(chatMarkdown(c), 'Copied the whole chat as Markdown.', 'Nothing to copy yet.')) },
  { name: 'save', hint: 'Save the chat as a file', run: (_a, chat) => withChat(chat, (c) => ({ note: saveMarkdown(safeFileName(c.title, 'md'), chatMarkdown(c)).then((where) => (where ? `Saved to ${where}.` : 'Not saved.')) })) },
  { name: 'saveall', hint: 'Save every open chat as one file', run: () => saveAll() },
  { name: 'copy', hint: 'Copy the last answer', run: (_a, chat) => copy(lastReply(chat), 'Copied the last answer.', 'There is no answer to copy.') },
  { name: 'code', hint: 'Copy the last code block', run: (_a, chat) => copy([...lastReply(chat).matchAll(/```[^\n]*\n([\s\S]*?)```/g)].pop()?.[1].trimEnd() ?? '', 'Copied the last code block.', 'The last answer has no code block.') },
  { name: 'quote', hint: 'Quote the last answer', run: (arg, chat) => (lastReply(chat) ? { draft: `${(arg || lastReply(chat).slice(0, 280)).split('\n').map((l) => `> ${l}`).join('\n')}\n\n` } : { note: 'There is no answer to quote.' }) },
  { name: 'status', hint: 'Model and chat size', run: (_a, chat) => ({ note: status(chat) }) },
  { name: 'outline', hint: 'List your questions in this chat', run: (_a, chat) => ({ note: outline(chat) }) },
  { name: 'duplicate', hint: 'Copy this chat to try something else', run: (_a, chat) => withChat(chat, (c) => (c.messages.length ? { note: duplicate(c).catch((e: Error) => e.message) } : { note: 'Send a message first.' })) },
  { name: 'compact', hint: 'Summarize older turns now', run: (_a, chat) => withChat(chat, (c) => ({ note: contextCompactionService.compactNow(c.id, 6, true).then((done) => (done ? 'Older turns are now summarized.' : 'There is not enough in this chat to summarize yet.')) })) },
  { name: 'title', hint: 'Rename this chat', run: (arg, chat) => withChat(chat, (c) => { if (!arg) return { note: 'Type the new name after /title.' }; useChatStore.getState().renameConversation(c.id, arg); return { note: `Renamed to "${arg.slice(0, 100)}".` }; }) },
  { name: 'pin', hint: 'Pin or unpin this chat', run: (_a, chat) => withChat(chat, (c) => { useChatStore.getState().setConversationPinned(c.id, !c.isPinned); return { note: c.isPinned ? 'Unpinned.' : 'Pinned.' }; }) },
  { name: 'archive', hint: 'Archive this chat', run: (_a, chat) => withChat(chat, (c) => { useChatStore.getState().setConversationArchived(c.id, !c.isArchived); return { note: c.isArchived ? 'Taken out of the archive.' : 'Archived. Find it under Chats.' }; }) },
  ...ASKS.map(([name, hint, message, needs]): Command => ({
    name, hint, run: (arg) => (needs && !arg ? { note: `Type ${needs} after /${name}.` } : { send: message.replace('%', arg).trim() }),
  })),
];

/** The commands that fit a "/prefix" being typed. */
export function commandSuggestions(message: string): Command[] {
  const m = /^\/([a-z]*)$/i.exec(message);
  return m ? CHAT_COMMANDS.filter((c) => c.name.startsWith(m[1].toLowerCase())) : [];
}

/** Runs the command the message is, or returns null when it is an ordinary message. */
export function runChatCommand(message: string, conversationId?: string | null): CommandResult | null {
  const m = /^\s*\/([a-z]+)(?:\s+([\s\S]*))?$/i.exec(message);
  const command = m && CHAT_COMMANDS.find((c) => c.name === m[1].toLowerCase());
  if (!m || !command) return null;
  const chat = useChatStore.getState().conversations.find((c) => c.id === conversationId);
  if (calledSlashTool(message) || calledSkill(message, chatSkills(chat))) return null;
  return command.run((m[2] ?? '').trim(), chat);
}

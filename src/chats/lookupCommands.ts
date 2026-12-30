/**
 * Commands that look things up in a chat or keep something from it: find, links, files, open tasks, what the next message
 * carries, saved facts, tone, taking back file changes, and saving a message as a command of your own.
 */
import { useAboutMe } from '../stores/aboutMeStore';
import { isProtectedConversation } from '../stores/autoMemory';
import { useChatStore } from '../stores/chatStore';
import { useProjectStore } from '../stores/projectStore';
import { usePromptLibrary } from '../prompts/store';
import { CHAT_TONES } from '../services/chatTone';
import { calledSlashTool } from '../services/tools/slashCommands';
import { calledSkill } from '../skills/selectSkills';
import { chatSkills } from '../skills/agentSkills';
import type { Conversation } from '../types';
import { setChatInstructions } from './chatInstructions';
import { spoken, withChat, type Command, type CommandResult } from './commandKit';

const NOT_KEPT = 'This chat is private or locked, so nothing from it is saved.';
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

/** The name a saved prompt is typed as: "Weekly review" is /weekly-review. */
export const commandName = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

function find(arg: string, chat?: Conversation): CommandResult {
  if (!arg) return { note: 'Type the words to look for after /find.' };
  const wanted = arg.toLowerCase();
  const hits = spoken(chat).map((m, i) => ({ ...m, n: i + 1 })).filter((m) => m.text.toLowerCase().includes(wanted));
  if (!hits.length) return { note: `"${arg}" is not in this chat.` };
  const lines = hits.slice(-10).map((m) => {
    const at = m.text.toLowerCase().indexOf(wanted);
    const from = Math.max(0, at - 30);
    return `${m.n}. ${m.role === 'user' ? 'You' : 'Assistant'}: ${from ? '…' : ''}${m.text.slice(from, at + wanted.length + 50).replace(/\s+/g, ' ')}`;
  });
  return { note: `${many(hits.length, 'message')} with "${arg}"${hits.length > 10 ? ', showing the latest 10' : ''}:\n${lines.join('\n')}` };
}

/** Trailing punctuation belongs to the sentence, and a closing bracket only belongs to the link if it opened one. */
function trimLink(url: string): string {
  let out = url.replace(/[.,;:!?*_]+$/, '');
  while (out.endsWith(')') && out.split('(').length < out.split(')').length) out = out.slice(0, -1).replace(/[.,;:!?*_]+$/, '');
  return out;
}

function links(chat?: Conversation): CommandResult {
  const found = [...new Set(spoken(chat).flatMap((m) => m.text.match(/https?:\/\/[^\s<>"'`\]]+/g) ?? []).map(trimLink))];
  return { note: found.length ? `${many(found.length, 'link')}:\n${found.slice(-30).join('\n')}` : 'There are no links in this chat.' };
}

function files(chat?: Conversation): CommandResult {
  const names = (chat?.messages ?? []).flatMap((m) => m.attachments ?? []).filter((a) => a.type !== 'audio')
    .map((a) => `${a.type === 'image' ? 'Picture' : 'File'}: ${a.fileName || a.uri.split('/').pop()}`);
  return { note: names.length ? `${many(names.length, 'attachment')}:\n${names.join('\n')}` : 'Nothing is attached in this chat.' };
}

/** Unticked "- [ ]" lines anywhere in the chat; a later "- [x]" of the same words closes one. */
function tasks(chat?: Conversation): CommandResult {
  const done = new Map<string, boolean>();
  for (const m of spoken(chat)) {
    for (const [, mark, words] of m.text.matchAll(/^\s*(?:[-*+]|\d+\.)\s+\[([ xX])\]\s+(.+)$/gm)) done.set(words.trim(), mark !== ' ');
  }
  const open = [...done].filter(([, ticked]) => !ticked).map(([words]) => `☐ ${words}`);
  return { note: open.length ? `${many(open.length, 'open task')}:\n${open.join('\n')}` : 'There are no unticked tasks in this chat.' };
}

async function projectLines(projectId: string): Promise<string[]> {
  const project = useProjectStore.getState().getProject(projectId);
  if (!project) return ['Project: it has been deleted'];
  const { ragService } = require('../services/rag');
  const documents = await ragService.getDocumentsInScope(projectId).catch(() => null) as Array<{ enabled?: number | boolean }> | null;
  const on = documents?.filter((d) => d.enabled !== 0 && d.enabled !== false).length ?? 0;
  return [`Project: ${project.name}`, `Project instructions: ${many(project.systemPrompt.trim().length, 'character')}`,
    documents ? `Project files: ${on} switched on, ${documents.length - on} off` : 'Project files: could not be read'];
}

function context(chat: Conversation): CommandResult {
  const { memories, memoryMode } = useAboutMe.getState();
  const toneName = CHAT_TONES.find((t) => t.id === chat.tonePreset)?.name ?? 'Balanced';
  const rest = [`Tone: ${toneName}`,
    memoryMode === 'off' ? 'Saved facts about you: switched off' : `Saved facts about you: ${memories.length}`,
    chat.compactionSummary ? 'Older turns go as a summary' : 'Every turn goes as written',
    ...(chat.enabledTools ? [`Tools for this chat: ${chat.enabledTools.length}`] : [])];
  const head = chat.projectId ? projectLines(chat.projectId) : Promise.resolve(['Project: none']);
  return { note: head.then((lines) => [...lines, ...rest].join('\n')) };
}

function memory(): CommandResult {
  const { memories } = useAboutMe.getState();
  return { note: memories.length ? `${many(memories.length, 'saved fact')}${memories.length > 20 ? ', showing the latest 20' : ''}:\n${memories.slice(-20).join('\n')}` : 'Nothing is remembered yet. Keep a fact with /remember.' };
}

function tone(arg: string, chat: Conversation): CommandResult {
  const picked = arg ? CHAT_TONES.find((t) => t.id.startsWith(arg.toLowerCase())) : undefined;
  if (!picked) return { note: `Type one of these after /tone:\n${CHAT_TONES.map((t) => `${t.id}: ${t.hint}`).join('\n')}` };
  useChatStore.getState().setConversationTone(chat.id, picked.id);
  return { note: `Tone set to ${picked.name}.` };
}

function rewind(chat: Conversation): CommandResult {
  const last = [...chat.messages].reverse().find((m) => m.role === 'user');
  if (!last) return { note: 'Send a message first.' };
  require('../screens/ChatScreen/rewindMessage').confirmRewind(last);
  return { note: '' };
}

function savePrompt(arg: string, chat: Conversation, taken: string[]): CommandResult {
  const name = commandName(arg);
  if (!name) return { note: 'Type a name for it after /saveprompt, in letters or numbers.' };
  if (taken.includes(name)) return { note: `/${name} is a built-in command. Pick another name.` };
  if (calledSlashTool(`/${name}`) || calledSkill(`/${name}`, chatSkills(chat))) return { note: `/${name} already runs a tool or skill. Pick another name.` };
  if (isProtectedConversation(chat)) return { note: NOT_KEPT };
  const text = [...spoken(chat)].reverse().find((m) => m.role === 'user')?.text;
  if (!text) return { note: 'Send the message you want to keep first.' };
  const library = usePromptLibrary.getState();
  const old = library.prompts.find((p) => commandName(p.title) === name);
  try {
    library.save({ id: old?.id, title: arg, text });
  } catch (error) { return { note: (error as Error).message }; }
  return { note: `${old ? 'Updated' : 'Saved'}. Type /${name} to use it. Where it says $ARGUMENTS, what you type after the name is put in.` };
}

function instruct(arg: string, chat: Conversation): CommandResult {
  const now = chat.instructions?.trim();
  if (!arg) return { note: now ? `This chat's instructions:\n${now}\nType /instruct off to remove them.` : 'Type what every answer in this chat should follow after /instruct.' };
  const off = ['off', 'clear'].includes(arg.toLowerCase());
  setChatInstructions(chat.id, off ? '' : arg.slice(0, 4000));
  return { note: off ? 'Instructions for this chat removed.' : 'Every answer in this chat will follow that. It replaces any earlier instructions for this chat.' };
}

/** Every chat that is not private or locked. */
export function openChats(): Conversation[] {
  const projects = useProjectStore.getState();
  return useChatStore.getState().conversations.filter((c) => !c.isPrivate && !c.pinVerifier && !c.protectedBlob
    && !(c.projectId && projects.getProject(c.projectId)?.pinVerifier) && spoken(c).length);
}

function stats(): CommandResult {
  const chats = openChats();
  if (!chats.length) return { note: 'There are no chats to count yet.' };
  const weekAgo = Date.now() - 7 * 86_400_000;
  const turns = chats.flatMap((c) => spoken(c));
  const words = (role: string) => turns.filter((t) => t.role === role).reduce((n, t) => n + t.text.split(/\s+/).length, 0);
  const meta = chats.flatMap((c) => c.messages.flatMap((m) => (m.generationMeta ? [m.generationMeta] : [])));
  const models = new Map<string, number>();
  for (const m of meta) if (m.modelName) models.set(m.modelName, (models.get(m.modelName) ?? 0) + 1);
  const top = [...models].sort((a, b) => b[1] - a[1])[0];
  const speeds = meta.flatMap((m) => (m.tokensPerSecond ? [m.tokensPerSecond] : []));
  return { note: [
    `${many(chats.length, 'chat')}, ${many(turns.length, 'message')}. ${many(chats.filter((c) => Date.parse(c.updatedAt) >= weekAgo).length, 'chat')} used in the last 7 days.`,
    `Words: ${words('user').toLocaleString('en-US')} from you, ${words('assistant').toLocaleString('en-US')} from the assistant.`,
    ...(top ? [`Most answers came from ${top[0]} (${top[1]}).`] : []),
    ...(speeds.length ? [`Average speed: ${(speeds.reduce((a, b) => a + b, 0) / speeds.length).toFixed(1)} tokens a second over ${many(speeds.length, 'answer')}.`] : []),
    'Private and locked chats are not counted.',
  ].join('\n') };
}

/** `taken` gives the built-in names a saved prompt may not use. */
export const lookupCommands = (taken: () => string[]): Command[] => [
  { name: 'find', hint: 'Find words in this chat', run: find },
  { name: 'links', hint: 'List the links in this chat', run: (_a, chat) => links(chat) },
  { name: 'files', hint: 'List what is attached', run: (_a, chat) => files(chat) },
  { name: 'tasks', hint: 'List the unticked tasks', run: (_a, chat) => tasks(chat) },
  { name: 'context', hint: 'What goes with your next message', run: (_a, chat) => withChat(chat, context) },
  { name: 'memory', hint: 'List the saved facts', run: () => memory() },
  { name: 'tone', hint: 'Set the tone of this chat', run: (arg, chat) => withChat(chat, (c) => tone(arg, c)) },
  { name: 'instruct', hint: 'Give this chat standing instructions', run: (arg, chat) => withChat(chat, (c) => instruct(arg, c)) },
  { name: 'stats', hint: 'Count your chats, words and speed', run: () => stats() },
  { name: 'rewind', hint: 'Take back the file changes from your last message', run: (_a, chat) => withChat(chat, rewind) },
  { name: 'saveprompt', hint: 'Keep your last message as a command', run: (arg, chat) => withChat(chat, (c) => savePrompt(arg, c, taken())) },
];

/** Your saved prompts, typed as commands. What follows the name replaces $ARGUMENTS, or goes after the text. */
export const savedPromptCommands = (): Command[] => usePromptLibrary.getState().prompts
  .map((p) => ({ name: commandName(p.title), text: p.text }))
  .filter((p, i, all) => p.name && all.findIndex((other) => other.name === p.name) === i)
  .map(({ name, text }) => ({
    name, hint: 'Your saved prompt',
    run: (arg: string) => ({ draft: text.includes('$ARGUMENTS') ? text.split('$ARGUMENTS').join(arg) : [text, arg].filter(Boolean).join('\n\n') }),
  }));

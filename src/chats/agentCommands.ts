/**
 * "/coder fix this" loads an agent into the chat the way a slash loads a skill or a tool. The agent stays for later
 * messages and brings its own tools, so a tool selection saved on the chat is cleared. "/agent off" takes it out.
 */
import { useAgentStore } from '../stores/agentStore';
import { useChatStore } from '../stores/chatStore';
import type { Conversation } from '../types';
import { withChat, type Command, type CommandResult } from './commandKit';

const slug = (name: string): string => name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const agents = () => useAgentStore.getState().agents.filter((a) => slug(a.name));

function load(chat: Conversation | undefined, agentId: string, name: string, message: string): CommandResult {
  return withChat(chat, (c) => {
    const store = useChatStore.getState();
    store.setConversationAgent(c.id, agentId);
    store.setConversationTools(c.id, null);
    return message ? { send: message } : { note: `${name} is now the agent for this chat, with its own tools. Type /agent off to remove it.` };
  });
}

function pick(arg: string, chat: Conversation | undefined): CommandResult {
  const [word = '', ...rest] = arg.split(/\s+/);
  if (word.toLowerCase() === 'off') {
    return withChat(chat, (c) => { useChatStore.getState().setConversationAgent(c.id, null); return { note: 'No agent on this chat now.' }; });
  }
  const found = agents().find((a) => slug(a.name) === slug(word));
  if (!found) return { note: `Type one of these after /agent, or "off":\n${agents().map((a) => `/${slug(a.name)}: ${a.name}`).join('\n')}` };
  return load(chat, found.id, found.name, rest.join(' ').trim());
}

/** One command per agent, by its name, plus /agent for a name that a tool or skill already uses. */
export function agentCommands(taken: string[]): Command[] {
  const own = agents()
    .filter((a) => !taken.includes(slug(a.name)) && slug(a.name) !== 'agent')
    .map((a): Command => ({ name: slug(a.name), hint: `Load the ${a.name} agent`, run: (arg, chat) => load(chat, a.id, a.name, arg) }));
  return [{ name: 'agent', hint: 'Load an agent, or turn it off', run: pick }, ...own];
}

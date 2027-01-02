/**
 * Slash commands that run another screen's job from the chat and bring the result back:
 * "/roundtable debate if we should raise prices" (or just "debate if …"), "/team code review …" and "/open maps".
 * The run is saved where its own screen lists it, so it can be opened there afterwards.
 */
import { formatById, ROUNDTABLE_FORMATS } from '../roundtable/formats';
import { advance, newSession, transcriptText, type Session } from '../roundtable/engine';
import { createRoundtable } from '../roundtable/localModel';
import { addProjectContext, saveProjectRoundtable } from '../roundtable/projectSessions';
import { useRoundtables } from '../roundtable/store';
import { listDestinations } from '../search/searchIndex';
import { useChatStore } from '../stores/chatStore';
import { useProjectStore } from '../stores/projectStore';
import { runTeamInProject, stopTeamRun } from '../teams/runner';
import { teamForPreset } from '../teams/teamChat';
import { TEAM_PRESETS } from '../teams/presets';
import { useTeamStore } from '../teams/store';
import { navigationRef } from '../utils/navigationRef';
import type { Conversation } from '../types';
import { withChat, type Command, type CommandResult } from './commandKit';

const plain = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** The longest name the text starts with, and what is left after it. */
function leading<T>(text: string, items: T[], namesOf: (item: T) => string[]): { item?: T; rest: string } {
  const words = text.trim().split(/\s+/);
  for (let n = Math.min(words.length, 5); n > 0; n -= 1) {
    const head = plain(words.slice(0, n).join(' '));
    const item = items.find((i) => namesOf(i).some((name) => plain(name) === head));
    if (item) return { item, rest: words.slice(n).join(' ') };
  }
  return { rest: text.trim() };
}

/** Which format and topic a request means. A yes-or-no question is debated; other topics go to the business team. Pure. */
export function roundtableRequest(arg: string): { formatId: string; topic: string } {
  const { item, rest } = leading(arg, ROUNDTABLE_FORMATS, (f) => [f.id, f.label]);
  const formatId = item?.id ?? (/^(if|whether|should)\b/i.test(rest) ? 'debate' : 'business-team');
  return { formatId, topic: rest };
}

const stops = new Map<string, () => void>();

function runRoundtable(arg: string, chat: Conversation, typed: string): CommandResult {
  if (arg.trim().toLowerCase() === 'stop') {
    stops.get(chat.id)?.();
    return { note: stops.has(chat.id) ? 'Stopping after the current turn.' : 'Nothing is running from this chat.' };
  }
  if (stops.has(chat.id)) return { note: 'A run from this chat is still going. Type /roundtable stop to end it.' };
  const { formatId, topic } = roundtableRequest(arg);
  const format = formatById(formatId)!;
  if (!topic) return { note: `Type what to discuss, e.g. /roundtable debate if we should raise prices. Formats: ${ROUNDTABLE_FORMATS.map((f) => f.id).join(', ')}.` };

  let stopped = false;
  let runner: ReturnType<typeof createRoundtable>;
  try { runner = createRoundtable(() => stopped); } catch (e) { return { note: (e as Error).message }; }
  stops.set(chat.id, () => { stopped = true; });

  const chats = useChatStore.getState();
  chats.addMessage(chat.id, { role: 'user', content: typed });
  const reply = chats.addMessage(chat.id, { role: 'assistant', content: `Running the ${format.label} round table on "${topic}". Turns appear here as they finish.` });
  const show = (content: string) => useChatStore.getState().updateMessageContent(chat.id, reply.id, content);
  const projectId = !chat.isPrivate && useProjectStore.getState().getProject(chat.projectId ?? '')?.kind === 'business' ? chat.projectId : undefined;
  // A private chat leaves no saved session behind.
  const keep = (s: Session) => { if (chat.isPrivate) return; if (s.projectId) saveProjectRoundtable(s); else useRoundtables.getState().save(s); };

  const run = async () => {
    let session = newSession(format, { topic, rounds: format.defaultRounds, notes: '' });
    if (projectId) session = await addProjectContext(session, projectId);
    const done = await advance(session, {
      ask: runner.ask, shouldStop: () => stopped, useModel: runner.useModel, modelUsed: runner.modelUsed, thinkingUsed: runner.thinkingUsed,
      onUpdate: (s) => { keep(s); if (s.turns.some((t) => !t.hidden)) show(transcriptText(s)); },
    });
    keep(done);
    const end = done.status === 'waiting' ? 'It is your turn. Open Roundtable to answer.' : done.status === 'done' ? 'Finished.' : done.error ? `Stopped: ${done.error}` : 'Stopped.';
    show(`${transcriptText(done)}\n\n${end}${chat.isPrivate ? '' : ' It is saved on the Roundtable screen.'}`);
  };
  run().catch((e: Error) => show(`The round table stopped: ${e.message}`))
    .finally(() => { stops.delete(chat.id); void runner.restore().catch(() => undefined); });
  return { note: `${format.label} round table started.` };
}

function runTeam(arg: string, chat: Conversation, typed: string): CommandResult {
  const saved = useTeamStore.getState().teams;
  const choices = [...saved.map((t) => ({ teamId: t.id, presetId: '', name: t.name })), ...TEAM_PRESETS.map((p) => ({ teamId: '', presetId: p.id, name: p.name }))];
  const { item, rest } = leading(arg, choices, (c) => [c.name, c.presetId, c.name.replace(/ (team|round table)$/i, '')]);
  if (arg.trim().toLowerCase() === 'stop') {
    const stoppedAny = saved.map((t) => stopTeamRun(t.id)).some(Boolean);
    return { note: stoppedAny ? 'Stopping the team.' : 'No team is running.' };
  }
  if (!item || !rest) return { note: `Type a team and its task, e.g. /team code review my login function. Teams:\n${choices.map((c) => c.name).join('\n')}` };
  const projectId = chat.isPrivate ? undefined : chat.projectId;
  const teamId = item.teamId || teamForPreset(item.presetId, projectId);
  if (!teamId) return { note: 'That team could not be made.' };
  useChatStore.getState().addMessage(chat.id, { role: 'user', content: typed });
  runTeamInProject(teamId, rest, { conversationId: chat.id, ...(projectId ? { projectId } : {}) })
    .catch((e: Error) => useChatStore.getState().addMessage(chat.id, { role: 'assistant', content: `The team stopped: ${e.message}` }));
  return { note: `${item.name} is working. Its turns appear here when it finishes.` };
}

function openNamed(arg: string): CommandResult {
  const screens = listDestinations();
  const found = screens.find((s) => plain(s.title) === plain(arg)) ?? screens.find((s) => plain(s.title).startsWith(plain(arg)));
  if (!arg || !found) return { note: 'Type the name of a screen after /open, for example /open maps.' };
  if (navigationRef.isReady()) (navigationRef.navigate as (name: string, params?: object) => void)(found.route, found.params);
  return { note: `Opened ${found.title}.` };
}

export const RUN_COMMANDS: Command[] = [
  { name: 'roundtable', hint: 'Run a round table here', run: (arg, chat) => withChat(chat, (c) => runRoundtable(arg, c, `/roundtable ${arg}`)) },
  { name: 'debate', hint: 'Debate a question here', run: (arg, chat) => withChat(chat, (c) => runRoundtable(arg ? `debate ${arg}` : '', c, `/debate ${arg}`)) },
  { name: 'team', hint: 'Give a team a task here', run: (arg, chat) => withChat(chat, (c) => runTeam(arg, c, `/team ${arg}`)) },
  { name: 'open', hint: 'Open a screen', run: (arg) => openNamed(arg) },
];

/** "debate if …", "debate whether …" and "run a round table on …" start one without a slash. */
export function runPlainRequest(message: string, chat: Conversation | undefined): CommandResult | null {
  const m = /^\s*(?:debate\s+(?=(?:if|whether|should)\b)|(?:run|start|hold) (?:a )?(?=(?:debate|round ?table)\b)(?:(?:round ?table)\s+)?(?:(?:on|about|to)\s+)?)([\s\S]+)$/i.exec(message);
  if (!m || !chat) return null;
  const arg = /^\s*debate\b/i.test(message) && !/^debate\b/i.test(m[1]) ? `debate ${m[1]}` : m[1].replace(/^debate (?:on|about) /i, 'debate ');
  return runRoundtable(arg, chat, message.trim());
}

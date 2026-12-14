/**
 * A coding task run overnight: the coding agent does it with its review-and-fix pass, the reply is kept as a coding chat the person
 * finds in the morning, and the result is noted for the morning briefing. Dependency changes still wait for a yes, as in any run.
 */
import { useChatStore } from '../stores/chatStore';
import { useAppStore } from '../stores/appStore';

/** The chat's title: "Overnight coding:" and the start of the task. Pure. */
export const overnightChatTitle = (task: string): string => `Overnight coding: ${task.replace(/\s+/g, ' ').trim().slice(0, 50)}`;

/** Runs the task, keeps the reply as a coding chat, and resolves with the reply (its first line is shown on the overnight card). */
export async function runOvernightCoding(task: string): Promise<string> {
  const text = task.trim();
  if (!text) throw new Error('Say what the coding step should do.');
  const { runCodingTask } = require('./codingTool') as typeof import('./codingTool');
  // Nobody is there to approve each file, so the run's files are held as one change for the morning.
  const reply = String(await runCodingTask(text, { review: true, unattended: true, progressKey: 'overnight' })).trim();
  if (!reply) throw new Error('The coding agent gave an empty reply.');
  const app = useAppStore.getState();
  const modelId = app.activeModelId ?? app.loadedTextModelId ?? app.downloadedModels[0]?.id ?? '';
  const chats = useChatStore.getState();
  const previous = chats.activeConversationId;
  const id = chats.createConversation(modelId, overnightChatTitle(text), undefined, false, 'coding');
  chats.addMessage(id, { role: 'user', content: text });
  chats.addMessage(id, { role: 'assistant', content: reply });
  if (previous) chats.setActiveConversation(previous);
  return `Done. The result is in the chat "${overnightChatTitle(text)}".\n${reply}`;
}

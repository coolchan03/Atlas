/**
 * Coding mode from the chat composer: the typed text is a coding task on the chat's project. The request and the reply
 * (paths and one-line summaries) are saved to the chat, the same as any other turn.
 */
import { runCodingTask } from '../../coding/codingTool';
import { runPlannedCoding } from '../../coding/bigTaskPlan';
import { isBigTask } from '../../coding/codingChat';
import { useChatStore } from '../../stores/chatStore';
import { logIgnored } from '../../utils/logIgnored';

/** The composer's coding handler for a chat on a project; undefined when the chat has no project or no saved conversation yet. */
export function codingModeHandler(conversationId: string | null | undefined, projectId: string | undefined): ((task: string) => void) | undefined {
  if (!conversationId || !projectId) return undefined;
  return (task) => { sendCodingTask(conversationId, projectId, task).catch(logIgnored('sendCodingTask()')); };
}

export async function sendCodingTask(conversationId: string, projectId: string, task: string): Promise<void> {
  const { addMessage } = useChatStore.getState();
  addMessage(conversationId, { role: 'user', content: `Coding task: ${task}` });
  // A big job is planned with the step_plan tool first, then written one step at a time.
  if (isBigTask(task)) {
    try {
      await runPlannedCoding({ task, projectId, conversationId }, (text) => addMessage(conversationId, { role: 'assistant', content: text }));
    } catch (e) {
      addMessage(conversationId, { role: 'assistant', content: String((e as Error)?.message || e) });
    }
    return;
  }
  let reply: string;
  try {
    reply = await runCodingTask(task, { projectId });
  } catch (e) {
    reply = String((e as Error)?.message || e);
  }
  addMessage(conversationId, { role: 'assistant', content: reply });
}

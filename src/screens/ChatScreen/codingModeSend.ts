/**
 * Coding mode from the chat composer: the typed text is a coding task on the chat's project. The request and the reply
 * (paths and one-line summaries) are saved to the chat, the same as any other turn.
 */
import { runCodingTask } from '../../coding/codingTool';
import { runStagedCoding } from '../../coding/bigTaskPlan';
import { classifyTaskSize } from '../../coding/taskSize';
import { useChatStore } from '../../stores/chatStore';
import { logIgnored } from '../../utils/logIgnored';

/**
 * One rule for the composer in every coding chat. When the model can call tools, the chat uses the normal chat tool loop (the
 * Coder agent plans, writes, tests and fixes with its tools). The direct coding runner is only the fallback for a model that
 * cannot call tools, so a small local model can still write files. It writes into the chat's work folder, so a coding chat
 * with no project can use it too. Pure, so the rule is tested without a screen.
 */
export function usesDirectCodingSend(isCodingChat: boolean, _hasProject: boolean, toolsReachable: boolean): boolean {
  return isCodingChat && !toolsReachable;
}

/** The composer's coding handler for a saved chat; the project is optional, since the files can go in the chat's work folder. */
export function codingModeHandler(conversationId: string | null | undefined, projectId?: string): ((task: string) => void) | undefined {
  if (!conversationId) return undefined;
  return (task) => { sendCodingTask(conversationId, projectId, task).catch(logIgnored('sendCodingTask()')); };
}

export async function sendCodingTask(conversationId: string, projectId: string | undefined, task: string): Promise<void> {
  const { addMessage } = useChatStore.getState();
  addMessage(conversationId, { role: 'user', content: `Coding task: ${task}` });
  // The task size sets the work: medium adds a review pass; large and extra large add a plan, debugging and improvement passes.
  if (classifyTaskSize(task).size !== 'small') {
    try {
      await runStagedCoding({ task, projectId, conversationId }, (text) => addMessage(conversationId, { role: 'assistant', content: text }));
    } catch (e) {
      addMessage(conversationId, { role: 'assistant', content: String((e as Error)?.message || e) });
    }
    return;
  }
  let reply: string;
  try {
    reply = await runCodingTask(task, { projectId, conversationId });
  } catch (e) {
    reply = String((e as Error)?.message || e);
  }
  addMessage(conversationId, { role: 'assistant', content: reply });
}

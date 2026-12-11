/**
 * The real step executor for roles. One step is one turn of the chat tool loop (runToolLoop) on a throwaway conversation,
 * so the model, the tool gate and the tool results are the same as in chat. The step may offer only the profile's
 * read-class tools (the policy in toolPolicy.ts; a role has no one to say yes to a write) plus the hand-off tool
 * `needs_person`. When the model calls that tool the step ends and returns "ask".
 */
import { useChatStore } from '../stores/chatStore';
import type { Message } from '../types';
import { classifyTool } from '../services/tools/toolPolicy';
import { runToolLoop } from '../services/generationToolLoop';
import { ROLE_QUESTION_TOOL } from './roleTools';
import type { RoleProfile } from './roleProfile';
import type { StepExecutor, StepResult } from './roleRunner';
import { REFACTOR_ROLE_ID, runRefactorStep } from './refactorStep';
import { readFile } from '../atlasTools/deviceTools';
import { parseReviewVerdict, reviewPrompt } from './roleReview';

/** Reads a workspace file as text for a refactor. A missing or unreadable file stops the step. */
async function readWorkspaceText(path: string): Promise<string> {
  const text = await readFile(path);
  if (/^(File not found|Could not read this file)/.test(text)) throw new Error(`Could not read ${path}: ${text}`);
  return text;
}

/** Built when a step runs, not at load: the question tool's name comes from another module that may still be loading. */
const roleSystem = (): string => [
  'You are doing one step of a task for the person. Use the tools you have when they help.',
  `If you cannot finish without the person's answer, call ${ROLE_QUESTION_TOOL} with one clear question and stop.`,
  'When the task is done, reply with the result in plain words. Do not invent facts you did not check.',
].join('\n');

/** The tools a step may offer the model: the profile's read-class tools, plus the hand-off tool. */
export function allowedStepTools(profile: RoleProfile): string[] {
  const readOnly = profile.tools.filter((t) => classifyTool(t) === 'read' && t !== ROLE_QUESTION_TOOL);
  return [...readOnly, ROLE_QUESTION_TOOL];
}

/** The reviewer turn: a throwaway conversation with no tools, so the reviewer can only read the result and reply. */
async function reviewTurn(taskId: string, goal: string, result: string): Promise<string> {
  const chat = useChatStore.getState();
  const conversationId = chat.createConversation('role', 'Role review', undefined, true);
  let reply = '';
  try {
    await runToolLoop({
      conversationId,
      messages: [{ id: `role-review-${taskId}`, role: 'user', content: reviewPrompt(goal, result), timestamp: Date.now() }],
      enabledToolIds: [],
      callbacks: {},
      isAborted: () => false,
      onThinkingDone: () => {},
      onFinalResponse: (content) => { reply = content; },
    });
  } finally {
    chat.deleteConversation(conversationId);
  }
  return reply;
}

/** Builds the executor that runs each step through the chat tool loop. */
export function makeStepExecutor(): StepExecutor {
  return async (goal, task, profile): Promise<StepResult> => {
    if (profile.id === REFACTOR_ROLE_ID) return runRefactorStep(goal, readWorkspaceText);
    const chat = useChatStore.getState();
    const conversationId = chat.createConversation('role', 'Role step', undefined, true);
    // An object, so TypeScript does not narrow the fields to null: they are set inside callbacks.
    const seen: { question: string | null; answer: string | null } = { question: null, answer: null };
    const now = Date.now();
    const userText = task.answer
      ? `${goal}\n\nThe person answered your earlier question: ${task.answer}`
      : goal;
    const messages: Message[] = [
      { id: `role-sys-${task.id}`, role: 'system', content: roleSystem(), timestamp: now },
      { id: `role-user-${task.id}`, role: 'user', content: userText, timestamp: now },
    ];
    try {
      await runToolLoop({
        conversationId,
        messages,
        enabledToolIds: allowedStepTools(profile),
        callbacks: {
          onToolCallStart: (name, args) => {
            if (name === ROLE_QUESTION_TOOL) seen.question = String(args?.question ?? '').trim() || 'The role needs your answer.';
          },
        },
        // Ends the turn after the hand-off call, so the model does not keep going past its question.
        isAborted: () => seen.question !== null,
        onThinkingDone: () => {},
        onFinalResponse: (content) => { seen.answer = content.trim(); },
      });
    } finally {
      chat.deleteConversation(conversationId);
    }
    if (seen.question) return { outcome: { kind: 'ask', question: seen.question } };
    if (!seen.answer) return { outcome: { kind: 'failed', error: 'The model gave no answer for this step.' } };
    const verdict = parseReviewVerdict(await reviewTurn(task.id, goal, seen.answer));
    if (!verdict.approved) return { outcome: { kind: 'failed', error: `Not approved: ${verdict.reason}` } };
    return { outcome: { kind: 'done' }, result: seen.answer };
  };
}

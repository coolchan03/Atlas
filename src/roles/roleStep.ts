/**
 * The real step executor for roles. One step is one turn of the chat tool loop (runToolLoop) on a throwaway conversation,
 * so the model, the tool gate and the tool results are the same as in chat. A read-only role (the default) offers only
 * the profile's read-class tools. An action role also offers the profile's write, send and execute tools; every such call
 * still goes through the tool gate and asks the person before it runs. Either way a step may call the hand-off tool
 * `needs_person`: when the model calls it the step ends and returns "ask".
 */
import { useChatStore } from '../stores/chatStore';
import type { Message } from '../types';
import { classifyTool } from '../services/tools/toolPolicy';
import { sharedOutcomeFromResult, sharedPermission } from '../services/shared';
import { runRegisteredToolLoop } from '../services/toolLoopRegistry';
import { releasePerCallApproval, requirePerCallApproval } from '../services/tools/runAuthorization';
import { activateChatJob, clearActiveJobFor } from '../execution/chatExecution';
import { getActiveRoleJobId } from './roleJobContext';
import type { ToolResult } from '../services/tools/types';
import { ROLE_QUESTION_TOOL } from './roleConstants';
import { isActionRole, type RoleProfile } from './roleProfile';
import type { StepExecutor, StepResult } from './roleRunner';
import { argsHash, receiptPreview, type RoleReceipt } from './roleReceipts';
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
const roleSystem = (action: boolean): string => [
  'You are doing one step of a task for the person. Use the tools you have when they help.',
  `If you cannot finish without the person's answer, call ${ROLE_QUESTION_TOOL} with one clear question and stop.`,
  action
    ? 'This is an action role: tools that change files or send data ask the person for approval before they run. After a change, check the result. Never repeat an action that already completed.'
    : 'This is a read-only role: you cannot change files. Describe any change the person should make.',
  'When the task is done, reply with the result in plain words. Do not invent facts you did not check.',
].join('\n');

/**
 * The tools a step may offer the model. Read-only roles get the profile's read-class tools only. Action roles get every
 * tool in the profile. The hand-off tool is always added.
 */
export function allowedStepTools(profile: RoleProfile): string[] {
  // The one shared permission rule decides what a read-only or action role may be offered (audit H24/H30).
  const roleMode = isActionRole(profile) ? 'action' : 'read-only';
  const listed = profile.tools.filter((tool) => tool !== ROLE_QUESTION_TOOL
    && sharedPermission({ tool, path: 'role', allowedTools: profile.tools, roleMode }).allowed);
  return [...new Set([...listed, ROLE_QUESTION_TOOL])];
}

/** The reviewer turn: a throwaway conversation with no tools, so the reviewer can only read the result and reply. */
async function reviewTurn(taskId: string, goal: string, result: string): Promise<string> {
  const chat = useChatStore.getState();
  const conversationId = chat.createConversation('role', 'Role review', undefined, true);
  let reply = '';
  try {
    await runRegisteredToolLoop({
      conversationId,
      messages: [{ id: `role-review-${taskId}`, role: 'user', content: reviewPrompt(goal, result), timestamp: Date.now() }],
      enabledToolIds: [],
      callbacks: {},
      isAborted: () => false,
      onThinkingDone: () => {},
      onFinalResponse: (content: string) => { reply = content; },
    });
  } finally {
    chat.deleteConversation(conversationId);
  }
  return reply;
}

export interface StepExecutorDeps {
  /** Called as soon as one tool call completes, so the runner can save the receipt before the step ends. */
  onReceipt?: (receipt: RoleReceipt) => void;
  /** Called when a step starts a tool or ends it, for a live status view. */
  onTool?: (tool: string | null) => void;
}

interface ReceiptState {
  taskId: string;
  attempt: number;
  call: number;
  open: { name: string; argsHash: string; risk: ReturnType<typeof classifyTool> } | null;
}

function makeReceipt(args: { state: ReceiptState; tool: string; hash: string; risk: RoleReceipt['risk']; result: ToolResult }): RoleReceipt {
  const { state, tool, hash, risk, result } = args;
  // One shared outcome separates refusals, errors and successes (audit H30).
  const outcome = sharedOutcomeFromResult(tool, result);
  const status: RoleReceipt['status'] = outcome.status === 'refused' ? 'refused' : outcome.status === 'error' ? 'error' : 'ok';
  return {
    id: `${state.taskId}-${state.attempt}-${state.call}`,
    key: `${state.taskId}:${state.attempt}:${state.call}`,
    taskId: state.taskId,
    attempt: state.attempt,
    tool,
    argsHash: hash,
    risk,
    status,
    at: Date.now(),
    resultPreview: receiptPreview(outcome.error ?? (outcome.content || result.content)),
  };
}

/** Builds the executor that runs each step through the chat tool loop. */
export function makeStepExecutor(deps: StepExecutorDeps = {}): StepExecutor {
  return async (goal, task, profile): Promise<StepResult> => {
    if (profile.id === REFACTOR_ROLE_ID) return runRefactorStep(goal, readWorkspaceText);
    const action = isActionRole(profile);
    const chat = useChatStore.getState();
    const conversationId = chat.createConversation('role', 'Role step', undefined, true);
    // An action step must ask the person for every changing tool, even when the task text says "save" (S1-02).
    if (action) requirePerCallApproval(conversationId);
    // Tool calls in this step are recorded in the role's shared ledger job (audit A01).
    const ledgerJobId = getActiveRoleJobId();
    if (ledgerJobId) activateChatJob(conversationId, ledgerJobId);
    // An object, so TypeScript does not narrow the fields to null: they are set inside callbacks.
    const seen: { question: string | null; answer: string | null } = { question: null, answer: null };
    const receipts: RoleReceipt[] = [];
    const receiptState: ReceiptState = { taskId: task.id, attempt: task.attempts, call: 0, open: null };
    const now = Date.now();
    const userText = task.answer
      ? `${goal}\n\nThe person answered your earlier question: ${task.answer}`
      : goal;
    const messages: Message[] = [
      { id: `role-sys-${task.id}`, role: 'system', content: roleSystem(action), timestamp: now },
      { id: `role-user-${task.id}`, role: 'user', content: userText, timestamp: now },
    ];
    try {
      await runRegisteredToolLoop({
        conversationId,
        messages,
        enabledToolIds: allowedStepTools(profile),
        callbacks: {
          onToolCallStart: (name: string, args: Record<string, any>) => {
            if (name === ROLE_QUESTION_TOOL) seen.question = String(args?.question ?? '').trim() || 'The role needs your answer.';
            else receiptState.open = { name, argsHash: argsHash(args), risk: classifyTool(name, args) };
            deps.onTool?.(name);
          },
          onToolCallComplete: (name: string, result: ToolResult) => {
            deps.onTool?.(null);
            if (name === ROLE_QUESTION_TOOL) return;
            receiptState.call += 1;
            const open = receiptState.open?.name === name ? receiptState.open : null;
            const receipt = makeReceipt({ state: receiptState, tool: name, hash: open?.argsHash ?? argsHash(null), risk: open?.risk ?? classifyTool(name), result });
            receipts.push(receipt);
            deps.onReceipt?.(receipt);
          },
        },
        // Ends the turn after the hand-off call, so the model does not keep going past its question.
        isAborted: () => seen.question !== null,
        onThinkingDone: () => {},
        onFinalResponse: (content: string) => { seen.answer = content.trim(); },
      });
    } finally {
      releasePerCallApproval(conversationId);
      if (ledgerJobId) clearActiveJobFor(conversationId);
      chat.deleteConversation(conversationId);
    }
    const withReceipts = receipts.length ? { receipts } : {};
    if (seen.question) return { outcome: { kind: 'ask', question: seen.question }, ...withReceipts };
    if (!seen.answer) return { outcome: { kind: 'failed', error: 'The model gave no answer for this step.' }, ...withReceipts };
    const verdict = parseReviewVerdict(await reviewTurn(task.id, goal, seen.answer));
    if (!verdict.approved) return { outcome: { kind: 'failed', error: `Not approved: ${verdict.reason}` }, ...withReceipts };
    return { outcome: { kind: 'done' }, result: seen.answer, ...withReceipts };
  };
}

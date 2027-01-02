/**
 * One team member's turn through the shared chat tool loop (runToolLoop). The loop sends native tool schemas, validates
 * arguments, applies the approval gate and the audit log, and keeps going until the member gives its final reply or its
 * scope budget runs out. There is no text <tool_call> adapter and no four-round ceiling on this path.
 *
 * The member's tool list, network permission and step/time budget come from its scope (scope.ts). A throwaway
 * conversation carries the turn, so team chat history stays clean; approvals still show in the app's approval host.
 * A saved receipt with a side-effecting tool call stops a resumed turn instead of repeating the change.
 */
import { askModel } from '../study/engine';
import { withFrozenAgentModel } from '../agents/agentModel';
import { runToolLoop } from '../services/generationToolLoop';
import { useAppStore } from '../stores/appStore';
import { useChatStore } from '../stores/chatStore';
import { allowToolsForChat } from '../services/tools/toolApprovals';
import { classifyTool } from '../services/tools/toolPolicy';
import { sharedOutcomeFromResult, sharedPermission } from '../services/shared';
import { activateChatJob, clearActiveJobFor } from '../execution/chatExecution';
import type { ToolResult } from '../services/tools/types';
import type { Message } from '../types';
import { argsHash, isSideEffectRisk, receiptPreview } from '../roles/roleReceipts';
import type { RunJournal } from './journal';
import { TeamReplyError } from './jsonReply';
import { isAutoApprovedTeamTool, scopeForMember, teamAutoApprovedTools, toolReceiptKey } from './scope';
import type { TeamMember, TeamPhase, TeamReceipt } from './types';

export interface NativeMemberTurnOptions {
  /** Full system prompt for this member, including its scoped tools and rules. */
  system: string;
  /** Stable key for this turn (member id + prompt hash), used for tool receipts. */
  stepKey: string;
  /** True when the team allows its members' write and send tools for this run (pre-approves them on the turn's chat). */
  allowApproval?: boolean;
  /** True when the team's project is protected: no tools at all, only text. */
  blockAll?: boolean;
  journal?: RunJournal;
  /** The shared durable ledger job for this team run (audit A01); each member tool call is recorded in it. */
  ledgerJobId?: string;
  isAborted?: () => boolean;
  onPhase?: (phase: TeamPhase) => void;
  /** Explicit remote server and model for this turn, so parallel remote members do not share one global selection. */
  modelTarget?: { serverId: string; modelId: string };
  /** Project the team works in; read-only tools such as search_code use its work folder and project scope. */
  projectId?: string;
}

/** One shared outcome decides whether a member tool result is ok, refused or an error (audit H30). */
const receiptStatus = (name: string, result: ToolResult): TeamReceipt['status'] => {
  const outcome = sharedOutcomeFromResult(name, result);
  if (outcome.status === 'refused') return 'refused';
  if (outcome.status === 'error') return 'error';
  return 'ok';
};

/** A plain message when a resumed turn would repeat an action that already completed. */
function committedActionsNote(journal: RunJournal | undefined, prefix: string, member: TeamMember): string | null {
  const committed = journal?.turnReceipts(`${prefix}:`).filter((r) => r.status === 'ok' && isSideEffectRisk(r.risk)) ?? [];
  if (committed.length === 0) return null;
  const tools = [...new Set(committed.map((r) => r.tool))].join(', ');
  return `${member.name} already ran ${tools} before the app closed. The turn stopped so the action is not repeated. Check the result, then start a new run.`;
}

interface TurnState { reply: string; aborted: boolean; callIndex: number; last: { name: string; argsHash: string; risk: TeamReceipt['risk']; index: number } | null }

async function runWithTools(args: { member: TeamMember; prompt: string; opts: NativeMemberTurnOptions; tools: string[]; budget: { maxSteps: number; maxSeconds: number } }): Promise<string> {
  const { member, prompt, opts, tools, budget } = args;
  const note = committedActionsNote(opts.journal, opts.stepKey, member);
  if (note) throw new TeamReplyError(note);
  const chat = useChatStore.getState();
  const conversationId = chat.createConversation(useAppStore.getState().activeModelId ?? '', 'Team member turn', undefined, true);
  if (opts.ledgerJobId) activateChatJob(conversationId, opts.ledgerJobId);
  if (opts.allowApproval) {
    // Only safe reversible writes are pre-approved by the team toggle. Sends, finance, deletes and commands keep
    // asking the person, and the tool gate writes the audit entry (audit N20).
    const preApproved = teamAutoApprovedTools(tools);
    if (preApproved.length > 0) allowToolsForChat(conversationId, preApproved);
  }
  const now = Date.now();
  const deadline = now + budget.maxSeconds * 1000;
  const state: TurnState = { reply: '', aborted: false, callIndex: 0, last: null };
  const messages: Message[] = [
    { id: `team-sys-${opts.stepKey}`, role: 'system', content: opts.system, timestamp: now },
    { id: `team-user-${opts.stepKey}`, role: 'user', content: prompt, timestamp: now },
  ];
  const recordResult = (name: string, result: ToolResult): void => {
    const cur = state.last;
    if (cur && cur.name === name) {
      const receipt: TeamReceipt = {
        id: `${opts.stepKey}-${cur.index}`, key: toolReceiptKey(opts.stepKey, cur.index, { name, args: cur.argsHash }),
        memberId: member.id, tool: name, argsHash: cur.argsHash, risk: cur.risk, status: receiptStatus(name, result),
        at: new Date().toISOString(), resultPreview: receiptPreview(result.error ?? result.content), resultContent: result.content,
      };
      opts.journal?.recordReceipt(receipt);
    }
    if (state.callIndex >= budget.maxSteps || Date.now() > deadline) state.aborted = true;
  };
  try {
    await runToolLoop({
      conversationId,
      messages,
      enabledToolIds: tools,
      ...(opts.projectId ? { projectId: opts.projectId } : {}),
      ...(opts.modelTarget ? { modelTarget: opts.modelTarget } : {}),
      callbacks: {
        onToolCallStart: (name, callArgs) => {
          state.callIndex += 1;
          const risk = classifyTool(name, callArgs);
          state.last = { name, argsHash: argsHash(callArgs), risk, index: state.callIndex };
          opts.journal?.setActive({ memberId: member.id, tool: name });
          const needsPerson = sharedPermission({ tool: name, args: callArgs, path: 'team', allowedTools: tools }).needsApproval;
          const autoApproved = !!opts.allowApproval && isAutoApprovedTeamTool(name);
          opts.onPhase?.(needsPerson && !autoApproved ? 'awaiting_permission' : 'running');
        },
        onToolCallComplete: (name, result) => {
          recordResult(name, result);
          opts.journal?.setActive({ tool: null });
          opts.onPhase?.(state.aborted ? 'paused' : 'thinking');
        },
      },
      isAborted: () => state.aborted || (opts.isAborted?.() ?? false) || Date.now() > deadline,
      onThinkingDone: () => opts.onPhase?.('thinking'),
      onFinalResponse: (content) => { state.reply = content.trim(); },
    });
  } finally {
    if (opts.ledgerJobId) clearActiveJobFor(conversationId);
    chat.deleteConversation(conversationId);
  }
  if (opts.isAborted?.()) throw new TeamReplyError('The team run was paused.');
  if (state.aborted) throw new TeamReplyError(`${member.name} reached its tool budget (${budget.maxSteps} steps, ${budget.maxSeconds} seconds) before giving a final reply.`);
  return state.reply;
}

/** Runs one member turn: text only when the member has no allowed tools, else the shared native tool pipeline. */
export async function runNativeMemberTurn(member: TeamMember, prompt: string, opts: NativeMemberTurnOptions): Promise<string> {
  const scoped = scopeForMember(member, { blockAll: opts.blockAll });
  // Freeze this member's preferred model (audit AG08/N03). Remote plans with tools route each turn to their own
  // server and model, so they run concurrently; local plans and shared global selections stay in one serialized lease.
  return withFrozenAgentModel(member.agentId, async (plan) => {
    if (scoped.tools.length === 0) {
      opts.onPhase?.('thinking');
      return (await askModel(opts.system, prompt)).trim();
    }
    const modelTarget = plan?.kind === 'remote' && plan.remoteServerId && plan.preferredModelId
      ? { serverId: plan.remoteServerId, modelId: plan.preferredModelId } : undefined;
    return runWithTools({ member, prompt, opts: modelTarget ? { ...opts, modelTarget } : opts, tools: scoped.tools, budget: scoped.budget });
  }, { concurrentRemote: scoped.tools.length > 0 });
}

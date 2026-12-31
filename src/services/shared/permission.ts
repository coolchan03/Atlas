/**
 * Shared permission adapter (audit H30).
 *
 * One decision shape for every execution path: chat, a team member, a role step and a scheduled task. The risk class comes
 * from the one tool policy (`toolPolicy.ts`). Scope lists, the read-only role rule, pre-approved grants and unattended runs
 * are applied here, so the same tool gets the same answer whatever started the run.
 */
import { classifyTool, needsApproval, type ToolRiskClass } from '../tools/toolPolicy';

export type ExecutionPath = 'chat' | 'team' | 'role' | 'schedule';
export type DecisionApproval = 'not-needed' | 'policy' | 'person' | 'denied';

export interface SharedPermissionRequest {
  tool: string;
  args?: Record<string, unknown>;
  path: ExecutionPath;
  /** Tools this run may use, when the path scopes them (a team member, a role profile, a scheduled task). */
  allowedTools?: readonly string[];
  /** Roles only: 'read-only' is the safe default and refuses changing tools; 'action' allows them with a gate. */
  roleMode?: 'read-only' | 'action';
  /** True when a saved approval already covers this call (a team run or a scheduled grant). */
  preApproved?: boolean;
  /** True when no person is present to answer an approval request (a closed-app scheduled run). */
  unattended?: boolean;
}

export interface SharedPermissionDecision {
  readonly allowed: boolean;
  readonly needsApproval: boolean;
  readonly approval: DecisionApproval;
  readonly risk: ToolRiskClass;
  readonly reason: string;
}

/** Tool classes that change something: files, saved data, messages, code or commands. */
export const CHANGING_RISKS: readonly ToolRiskClass[] = ['edit', 'write', 'send', 'execute'];

const PATH_LABEL: Record<ExecutionPath, string> = {
  chat: 'chat', team: 'team member', role: 'role', schedule: 'scheduled task',
};

const decision = (value: SharedPermissionDecision): SharedPermissionDecision => Object.freeze(value);

/** Tools that move the screen the person is on: fine when they ask in a chat, never from a team, a role or a timed run. */
const MOVES_SCREEN: ReadonlySet<string> = new Set(['open_screen']);

/**
 * Decides whether a tool call may run, needs the person's approval, or is refused. Rules, in order:
 * 1. A scope list (when given) must contain the tool.
 * 2. A read-only role refuses every changing tool.
 * 3. A role action step asks before every changing tool; other paths ask by the shared risk policy.
 * 4. A pre-approved call runs under its saved grant; an unattended call that still needs a yes is refused.
 */
export function sharedPermission(request: SharedPermissionRequest): SharedPermissionDecision {
  const risk = classifyTool(request.tool, request.args);
  const pathName = PATH_LABEL[request.path] ?? 'run';
  if (request.allowedTools && !request.allowedTools.includes(request.tool)) {
    return decision({
      allowed: false, needsApproval: false, approval: 'denied', risk,
      reason: `The tool "${request.tool}" is not in the scope of this ${pathName}, so it did not run.`,
    });
  }
  if (MOVES_SCREEN.has(request.tool) && (request.path !== 'chat' || request.unattended)) {
    return decision({
      allowed: false, needsApproval: false, approval: 'denied', risk,
      reason: `Only the chat you are in can move your screen, so "${request.tool}" did not run in this ${pathName}.`,
    });
  }
  const roleAction = request.path === 'role' && request.roleMode === 'action';
  if (request.path === 'role' && !roleAction && risk !== 'read') {
    const changing = CHANGING_RISKS.includes(risk);
    return decision({
      allowed: false, needsApproval: false, approval: 'denied', risk,
      reason: changing
        ? `This role is read-only, so the changing tool "${request.tool}" did not run. Use an action role to allow changes with approval.`
        : `This role is read-only, so the ${risk} tool "${request.tool}" did not run. Only read tools run in a read-only role.`,
    });
  }
  const asksByPolicy = needsApproval(risk) || (roleAction && CHANGING_RISKS.includes(risk));
  if (!asksByPolicy) {
    return decision({
      allowed: true, needsApproval: false, approval: 'not-needed', risk,
      reason: `A ${risk} tool runs without approval.`,
    });
  }
  if (request.preApproved) {
    return decision({
      allowed: true, needsApproval: false, approval: 'person', risk,
      reason: 'A saved approval covers this call.',
    });
  }
  if (request.unattended) {
    return decision({
      allowed: false, needsApproval: true, approval: 'denied', risk,
      reason: `The ${risk} tool "${request.tool}" needs a person's approval, and no one is present to approve it in this unattended run.`,
    });
  }
  return decision({
    allowed: true, needsApproval: true, approval: 'person', risk,
    reason: `The ${risk} tool "${request.tool}" needs the person's approval before it runs.`,
  });
}

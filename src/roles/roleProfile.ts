/**
 * A role profile: a name, the limits a role runs under (see roleLimits.ts), the only tools it may use and its mode.
 * Creating a profile checks every field and fails closed: a missing or out-of-range limit, a write tool in a read-only
 * profile, or an empty tool list is refused rather than defaulted. Pure.
 */
import { checkRoleLimit, type RoleLimits, type RoleUsage, type LimitVerdict } from './roleLimits';
import { classifyTool } from '../services/tools/toolPolicy';

/** read-only (the default) offers only read tools. action also offers the profile's write/send/execute tools, each gated by approval. */
export type RoleMode = 'read-only' | 'action';

export interface RoleProfile { id: string; name: string; limits: RoleLimits; tools: string[]; mode?: RoleMode }

/** Hard ceilings a profile cannot exceed, whatever the person types: 8 hours, 500 actions, 100 dollars. */
export const ROLE_HARD_MAX: RoleLimits = { maxMinutes: 480, maxActions: 500, maxSpendCents: 10000 };

export type ProfileResult = { ok: true; profile: RoleProfile } | { ok: false; error: string };

const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

export function makeRoleProfile(input: { id: string; name: string; limits: RoleLimits; tools: string[]; mode?: RoleMode | string }): ProfileResult {
  if (!ID.test(input.id)) return { ok: false, error: 'The role id must be 1 to 40 lowercase letters, digits or dashes.' };
  const name = input.name.trim();
  if (!name || name.length > 60) return { ok: false, error: 'The role name must be 1 to 60 characters.' };
  const { maxMinutes, maxActions, maxSpendCents } = input.limits;
  const numbers = [maxMinutes, maxActions, maxSpendCents];
  if (!numbers.every((n) => Number.isFinite(n) && n > 0)) return { ok: false, error: 'Every limit must be a number above zero.' };
  if (maxMinutes > ROLE_HARD_MAX.maxMinutes || maxActions > ROLE_HARD_MAX.maxActions || maxSpendCents > ROLE_HARD_MAX.maxSpendCents) {
    return { ok: false, error: 'A limit is above the hard maximum.' };
  }
  const mode = input.mode === undefined || input.mode === '' ? 'read-only' : input.mode;
  if (mode !== 'read-only' && mode !== 'action') return { ok: false, error: 'The role mode must be "read-only" or "action".' };
  const tools = [...new Set(input.tools.map((t) => t.trim()).filter(Boolean))];
  if (tools.length === 0) return { ok: false, error: 'A role needs at least one tool.' };
  if (mode === 'read-only') {
    const changing = tools.filter((t) => classifyTool(t) !== 'read');
    if (changing.length > 0) {
      return { ok: false, error: `A read-only role cannot use tools that change things: ${changing.join(', ')}. Choose mode "action" to allow them, with approval for each change.` };
    }
  }
  return { ok: true, profile: { id: input.id, name, limits: { maxMinutes, maxActions, maxSpendCents }, tools, mode } };
}

/** Whether the profile lets the role use this tool. */
export const roleAllowsTool = (profile: RoleProfile, tool: string): boolean => profile.tools.includes(tool);

/** True only when the person configured this role as an action role. Missing mode means read-only. */
export const isActionRole = (profile: Pick<RoleProfile, 'mode'>): boolean => profile.mode === 'action';

/** The limit check for a running role, using the profile's own limits. */
export const checkProfileLimit = (profile: RoleProfile, usage: RoleUsage): LimitVerdict => checkRoleLimit(usage, profile.limits);

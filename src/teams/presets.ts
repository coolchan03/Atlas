import type { Team, TeamCheck, TeamMember, TeamMode } from './types';

/** Omit applied to each member of the check union (plain Omit would merge the union and lose the variant fields). */
type CheckWithoutId = TeamCheck extends infer C ? (C extends TeamCheck ? Omit<C, 'id'> : never) : never;

/** A starting team. Presets are data: instantiate one to get a team the person can edit or clone. */
export interface TeamPreset {
  id: string;
  name: string;
  description: string;
  members: Omit<TeamMember, 'id'>[];
  checks: CheckWithoutId[];
  roundLimit: number;
  /** Unset = review mode (one writer, reviewers in turn). 'parallel' runs separate workstreams merged by a reviewer. */
  mode?: TeamMode;
}

export const TEAM_PRESETS: TeamPreset[] = [
  {
    id: 'writer-editor',
    name: 'Writer and editor',
    description: 'A writer drafts a chapter. An editor checks it against the outline, the banned words and the project documents.',
    members: [
      { name: 'Writer', agentId: 'writer', rolePrompt: 'Draft the chapter from the task. Keep to the outline and the project documents.', tools: [] },
      { name: 'Editor', rolePrompt: 'Read the draft against the outline and the project documents. Report only real problems, each quoting its passage.', tools: [] },
    ],
    checks: [
      { kind: 'outline', name: 'Outline coverage', items: [] },
      { kind: 'banned', name: 'Banned words', words: ['utilize', 'leverage', 'delve'] },
      { kind: 'documents', name: 'Required documents', required: [] },
    ],
    roundLimit: 3,
  },
  {
    id: 'two-agent-review',
    name: 'Two-agent review',
    description: 'One agent writes a message and a second agent reviews it. Open points go back to the writer, then to you.',
    members: [
      { name: 'Author', rolePrompt: 'Write the message from the task. Answer each finding by fixing it or saying why not.', tools: [] },
      { name: 'Reviewer', rolePrompt: 'Review the message for errors, gaps and unclear claims. Quote the passage for each finding.', tools: [] },
    ],
    checks: [{ kind: 'banned', name: 'Banned words', words: [] }],
    roundLimit: 3,
  },
  {
    id: 'business-round-table',
    name: 'Business round table',
    description: 'CEO, CFO, marketing and HR leads turn a decision into prioritized work. Each does their own part, then the CEO checks it together.',
    mode: 'parallel',
    members: [
      { name: 'CFO', teamRole: 'worker', rolePrompt: 'Handle money: price, cost, cash flow and break-even. Show every sum and use only numbers you were given.', tools: [] },
      { name: 'Marketing', teamRole: 'worker', rolePrompt: 'Handle clients and messaging: who to reach, where, with what offer, and a short draft of the material. Promise nothing the person did not say.', tools: [] },
      { name: 'HR', teamRole: 'worker', rolePrompt: 'Handle people: who does each step, hours needed, hiring or training. Say which employment rules depend on the location and where to check.', tools: [] },
      { name: 'CEO', teamRole: 'reviewer', rolePrompt: 'Order the work by priority, resolve conflicts between the parts, and end with a numbered action list: action, owner, due date and what done looks like.', tools: [] },
    ],
    checks: [{ kind: 'banned', name: 'Banned words', words: [] }],
    roundLimit: 1,
  },
  {
    id: 'parallel-workstreams',
    name: 'Parallel workstreams',
    description: 'Three workers do separate subtasks at the same time. A reviewer resolves conflicting files and checks the merged result.',
    mode: 'parallel',
    members: [
      { name: 'Writer', agentId: 'writer', teamRole: 'worker', rolePrompt: 'Draft your part of the task in plain language. Say what you produced and which files you changed.', tools: [] },
      { name: 'Researcher', teamRole: 'worker', rolePrompt: 'Find the facts your part of the task needs. Give a short report with sources where you have them.', tools: [] },
      { name: 'Checker', teamRole: 'worker', rolePrompt: 'Check the numbers, names and steps in your part of the task. Report errors and what you checked.', tools: [] },
      { name: 'Reviewer', teamRole: 'reviewer', rolePrompt: 'Resolve conflicting files and review the merged result against the task. Quote the passage for each finding.', tools: [] },
    ],
    checks: [{ kind: 'banned', name: 'Banned words', words: ['utilize', 'leverage', 'delve'] }],
    roundLimit: 1,
  },
];

/** A new team from a preset. `newId` supplies ids so the module stays pure. */
export function instantiatePreset(preset: TeamPreset, newId: () => string, now: string): Team {
  return {
    id: newId(),
    name: preset.name,
    presetId: preset.id,
    roundLimit: preset.roundLimit,
    members: preset.members.map((m) => ({ ...m, id: newId(), tools: [...m.tools] })),
    checks: preset.checks.map((c) => ({ ...c, id: newId() }) as TeamCheck),
    createdAt: now,
    updatedAt: now,
    ...(preset.mode ? { mode: preset.mode } : {}),
  };
}

/** A copy of a team the person can edit. Members and checks get new ids; the copy is not tied to a preset. */
export function cloneTeam(team: Team, newId: () => string, now: string): Team {
  return {
    ...team,
    id: newId(),
    name: `${team.name} copy`,
    members: team.members.map((m) => ({ ...m, id: newId(), tools: [...m.tools] })),
    checks: team.checks.map((c) => ({ ...c, id: newId() }) as TeamCheck),
    createdAt: now,
    updatedAt: now,
  };
}

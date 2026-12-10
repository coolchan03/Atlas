import type { Team, TeamCheck, TeamMember } from './types';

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

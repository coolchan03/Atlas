import type { Team, TeamCheck, TeamPreset } from './types';
import { BUSINESS_PRESET, JOB_PRESETS, ROUNDTABLE_PRESETS, TEAM_TOOLKIT } from './rolePresets';

export type { TeamPreset } from './types';

export const TEAM_PRESETS: TeamPreset[] = [
  {
    id: 'writer-editor',
    name: 'Writer and editor',
    description: 'A writer drafts a chapter. An editor checks it against the outline, the banned words and the project documents.',
    members: [
      { name: 'Writer', agentId: 'writer', rolePrompt: 'Draft the chapter from the task. Keep to the outline and the project documents.', tools: [...TEAM_TOOLKIT], scope: { network: true } },
      { name: 'Editor', rolePrompt: 'Read the draft against the outline and the project documents. Report only real problems, each quoting its passage.', tools: [...TEAM_TOOLKIT], scope: { network: true } },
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
      { name: 'Author', rolePrompt: 'Write the message from the task. Answer each finding by fixing it or saying why not.', tools: [...TEAM_TOOLKIT], scope: { network: true } },
      { name: 'Reviewer', rolePrompt: 'Review the message for errors, gaps and unclear claims. Quote the passage for each finding.', tools: [...TEAM_TOOLKIT], scope: { network: true } },
    ],
    checks: [{ kind: 'banned', name: 'Banned words', words: [] }],
    roundLimit: 3,
  },
  BUSINESS_PRESET,
  {
    id: 'code-deep-dive',
    name: 'Code deep dive',
    description: 'A lead and four reviewers go through the code for bugs, security, speed, tests and readability. The lead writes the first review, the others add findings in turn, then the lead gives a prioritized fix plan with checks.',
    members: [
      { name: 'Lead reviewer', rolePrompt: 'Write the first full review and improvement plan from the task and the code supplied. List the biggest risks first, with the exact file, line or fragment for each. Then answer every finding, revise the plan, and end with a numbered fix list with checks that prove each fix.', tools: [...TEAM_TOOLKIT, 'run_code', 'search_code'], scope: { network: true } },
      { name: 'Bug hunter', rolePrompt: 'Find real bugs and edge cases in the code supplied. Quote the exact file, line or fragment, say how it fails and give the smallest test that shows it. Do not invent code you cannot see.', tools: [...TEAM_TOOLKIT, 'run_code', 'search_code'], scope: { network: true } },
      { name: 'Security reviewer', rolePrompt: 'Look for injection, unsafe input, secrets in code, missing access checks and unsafe file or network use. Quote the exact file, line or fragment and give the fix. Do not invent risks.', tools: [...TEAM_TOOLKIT, 'run_code', 'search_code'], scope: { network: true } },
      { name: 'Speed reviewer', rolePrompt: 'Look for slow loops, repeated work, memory waste and blocking calls. Quote the exact file, line or fragment, give the change and say how to measure the gain. Do not promise a speedup without a measurement.', tools: [...TEAM_TOOLKIT, 'run_code', 'search_code'], scope: { network: true } },
      { name: 'Test and readability reviewer', rolePrompt: 'Check names, structure, dead code and missing tests. Quote the exact file, line or fragment, give the change and name the test that should protect it.', tools: [...TEAM_TOOLKIT, 'run_code', 'search_code'], scope: { network: true } },
    ],
    checks: [{ kind: 'banned', name: 'Banned words', words: [] }],
    roundLimit: 2,
  },
  ...JOB_PRESETS,
  ...ROUNDTABLE_PRESETS,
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

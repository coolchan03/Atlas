import type { ToolDefinition } from '../services/tools/types';

/** Loads user-enabled skill instructions; a skill does not grant additional tool access. */
export const SKILL_TOOL_SPECS: ToolDefinition[] = [{
  id: 'activate_skill', name: 'activate_skill', displayName: 'Use an available skill', icon: 'zap',
  description: 'Load the instructions for one of the user-enabled skills listed in the system prompt. Use when a listed skill directly fits the request, then continue the task using its instructions. Loading gives text. Some skills also have their own scripts: give "script" to run one inside the app, with network access. The skill does not grant tools or permissions.',
  parameters: {
    skill: { type: 'string', description: 'The exact skill name shown in the available skills list, without a leading slash', required: true },
    request: { type: 'string', description: 'The part of the user request that the skill should help with, to select relevant reference material' },
    page: { type: 'number', description: 'For a long skill: which page of its instructions to load (starts at 1). Leave out for the main instructions' },
    script: { type: 'string', description: 'To run one of the skill\'s own scripts, its name such as scripts/report.py' },
    arguments: { type: 'array', description: 'The command line arguments for that script, one per item' },
    files: { type: 'object', description: 'Input files for that script: { "name.csv": "text" }. Attached documents are already available' },
  },
}];

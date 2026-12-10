/** The role tool definitions. Behaviour lives in src/roles/roleTools.ts. */
import { ToolDefinition } from './types';

export const ROLE_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'start_role',
    name: 'start_role',
    displayName: 'Start a role',
    icon: 'play',
    description: 'Start a role that works through a list of tasks, one after another, under a time, step and spending limit. Give one task per line in "tasks". The role stops at its limits and when the person presses stop. If a task needs the person, the role waits and shows the question (use answer_role to reply). Returns the status.',
    parameters: {
      role: { type: 'string', description: 'A short name for the role (default Helper)' },
      kind: { type: 'string', description: 'Use "refactor" to plan a rename or move: each task is a JSON goal {"op","from","to","files"}. The role plans and reviews the edits and applies nothing. Leave empty for a general role.' },
      tasks: { type: 'string', description: 'One task per line', required: true },
      max_minutes: { type: 'string', description: 'Time limit in minutes (default 30, at most 480)' },
      max_actions: { type: 'string', description: 'Step limit (default 20, at most 500)' },
      max_spend_cents: { type: 'string', description: 'Spending limit in cents (default 100, at most 10000)' },
    },
  },
  {
    id: 'role_status',
    name: 'role_status',
    displayName: 'Role status',
    icon: 'list',
    description: 'Show the current role: each task and its status, the limits used, and why it stopped. Report this text; do not invent progress.',
    parameters: {},
  },
  {
    id: 'answer_role',
    name: 'answer_role',
    displayName: 'Answer a role',
    icon: 'message-circle',
    description: "Give the person's answer to a task that is waiting for it (see role_status), then the role carries on.",
    parameters: {
      task: { type: 'string', description: 'The task id, e.g. t1', required: true },
      answer: { type: 'string', description: "The person's answer, in their words", required: true },
    },
  },
  {
    id: 'needs_person',
    name: 'needs_person',
    displayName: 'Ask the person (role)',
    icon: 'help-circle',
    description: 'Only inside a role step: call this with one clear question when you cannot finish the task without the person\'s answer. The step stops there and the question is shown to the person. Do not guess the answer.',
    parameters: { question: { type: 'string', description: 'One clear question for the person', required: true } },
  },
  {
    id: 'stop_role',
    name: 'stop_role',
    displayName: 'Stop the role',
    icon: 'square',
    description: 'Stop the current role before its next step. A step already running finishes.',
    parameters: {},
  },
];

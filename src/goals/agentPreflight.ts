/**
 * Deterministic preflight for Agent Mode (candidate audit L04). It reads only the person's request, the offered tools and
 * a few environment facts. It never calls a model and never guesses a result. A clear multi-step request gets a managed
 * plan and goal-backed durable job; a one-step request stays a normal turn. A request that needs a missing capability
 * returns one plain blocker with a real remedy.
 */

import { androidHandoffFor, requestsAndroidAppControl, type AgentHandoff } from './agentHandoff';

export type AgentPreflightIntent = 'research' | 'artifact' | 'code' | 'browser' | 'email' | 'general';

export interface AgentPreflightInput {
  text: string;
  agentMode: boolean;
  hasGoal?: boolean;
  enabledTools: readonly string[];
  /** Platform.OS value: android, ios, windows, web or another host name. */
  platform?: string;
  remote?: boolean;
  /** True after the person pressed Start run in the separate consent prompt. */
  consentApproved?: boolean;
}

export interface AgentPreflight {
  shouldManage: boolean;
  goalText: string;
  plan: string[];
  intent: AgentPreflightIntent;
  blocker: string | null;
  backgroundRequested: boolean;
  costlyRequested: boolean;
  requiresConsent: boolean;
  /** True while background or costly work still needs the person's Start run confirmation. */
  consentNeeded: boolean;
  sideEffectRequested: boolean;
  maxRounds: number;
  maxToolCalls: number;
  /** Structured user handoff offered when this build cannot act inside another app (Android share sheet). */
  handoff: AgentHandoff | null;
}

const MAX_GOAL_TEXT = 200;
const MAX_PLAN_STEP = 140;
const MAX_PLAN_STEPS = 8;

const ACTION_VERBS = /\b(read|search|research|find|look\s+up|fetch|open|compare|analy[sz]e|summari[sz]e|write|draft|create|build|edit|fix|implement|refactor|test|run|save|export|download|upload|send|email|schedule|organi[sz]e|check|verify|review|collect|gather|extract|capture|book|order|pay|delete|submit|apply|publish)\b/gi;
const EXPLICIT_SEQUENCE = /\b(first|second|third|then|after\s+that|next|finally)\b|[;\n]+/i;
const RESEARCH_INTENT = /\b(research|sources?|citations?|cite|investigat\w*|look\s+(?:it|this)?\s*up|find\s+(?:information|out)|compare|evidence|pros\s+and\s+cons|deep\s+dive)\b/i;
const CODE_INTENT = /\b(code|coding|bug|fix|refactor|implement|repository|repo|git|pull\s+request|branch|run\s+(?:the\s+)?tests?|unit\s+tests?|build\s+(?:the\s+)?app|feature|typecheck|typescript)\b/i;
const BROWSER_CONTROL = /\b(click|press|fill\s+(?:in|out)?|type\s+into|submit\s+(?:the\s+)?form|log\s*in|sign\s*in|checkout|navigate|go\s+to\s+\S+\.\S+|open\s+\S+\.\S+|browse\s+the\s+site|website\s+and\s+(?:click|fill|type))\b/i;
const BROWSER_WORDS = /\b(website|web\s?page|browser|site|link|url|form|web)\b/i;
const EMAIL_WORDS = /\b(e-?mails?|inbox|mailbox|gmail|outlook|yahoo\s+mail|icloud\s+mail)\b/i;
const EMAIL_ACTION = /\b(send|reply|forward|check|read|scan|search|archive|delete)\b/i;
const ARTIFACT_WORDS = /\b(report|document|spreadsheet|pdf|slides?|file|artifact|csv|markdown|book|plan)\b/i;
const SIDE_EFFECT_WORDS = /\b(send|submit|publish|post|share|pay|buy|order|book|delete|remove|upload|apply|transfer|withdraw)\b/i;
const BACKGROUND_WORDS = /\b(in\s+(?:the\s+)?background|overnight|while\s+i\s+(?:sleep|am\s+away)|keep\s+running\s+after|closed\s+app)\b/i;
const COSTLY_WORDS = /\b(paid|pay\s+for|costly|expensive|unlimited|no\s+budget|as\s+long\s+as\s+it\s+takes|use\s+(?:the\s+)?cloud|spend\s+(?:money|tokens))\b/i;

const clip = (text: string, max: number): string => {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
};

const hasAny = (tools: readonly string[], names: readonly string[]): boolean => names.some((name) => tools.includes(name));

function distinctActions(text: string): string[] {
  const seen = new Set<string>();
  for (const match of text.matchAll(ACTION_VERBS)) {
    const word = match[1].toLowerCase().replace(/\s+/g, ' ');
    seen.add(word);
  }
  return [...seen];
}

function splitStepText(text: string): string[] {
  // Numbered or bulleted lists are already a plan.
  const lines = text.split(/\r?\n/).map((line) => line.replace(/^\s*(?:[-*]|\d+[.)])\s+/, '').trim()).filter((line) => line.length > 2);
  if (lines.length >= 2) return lines.slice(0, MAX_PLAN_STEPS);
  const clauses = text.split(/\s*(?:;\s*|\bthen\b|\bafter\s+that\b|\bnext\b|\bfinally\b)\s*/i)
    .map((part) => part.replace(/^[\s,.-]+|[\s,.-]+$/g, ''))
    .filter((part) => part.length > 3);
  if (clauses.length >= 2) return clauses.slice(0, MAX_PLAN_STEPS);
  const sentences = text.split(/(?<=[.!?])\s+/).map((part) => part.trim()).filter((part) => part.length > 3);
  return sentences.length >= 2 ? sentences.slice(0, MAX_PLAN_STEPS) : [];
}

function detectIntent(text: string): AgentPreflightIntent {
  if (CODE_INTENT.test(text) && /\b(code|bug|refactor|implement|repository|repo|git|pull\s+request|tests?|build|feature|typecheck)\b/i.test(text)) return 'code';
  if (EMAIL_WORDS.test(text)) return 'email';
  const browserSubject = BROWSER_WORDS.test(text) || /https?:\/\/|\b[\w-]+\.(?:com|org|net|io|app|dev|co|uk)\b/i.test(text);
  if (browserSubject && (BROWSER_CONTROL.test(text) || /\b(browse|website|web\s?page)\b/i.test(text))) return 'browser';
  if (RESEARCH_INTENT.test(text)) return 'research';
  if (ARTIFACT_WORDS.test(text) && /\b(write|create|build|edit|save|export|draft|make|update|generate)\b/i.test(text)) return 'artifact';
  return 'general';
}

function blockerFor(intent: AgentPreflightIntent, input: AgentPreflightInput, text: string): string | null {
  const tools = input.enabledTools;
  const platform = (input.platform ?? '').toLowerCase();
  if (platform === 'android' && requestsAndroidAppControl(text)) {
    // Even a stale screen-tool list cannot unlock Android cross-app control (audit AG-004).
    const remedy = 'Atlantis does not use AccessibilityService or fake taps. It can prepare the message and open the Android share sheet so you pick an app and press Send. Nothing is sent until you confirm. It can also use its own browser for websites. Ask a person to do steps that need another installed app.';
    return `Android cannot control other installed apps or tap their screens. ${remedy}`;
  }
  if (intent === 'email' && EMAIL_ACTION.test(text) && !tools.includes('email')) {
    return 'Email actions need a connected mailbox and the email tool. Connect a mailbox first, or use the draft tool for a text you can send yourself.';
  }
  if (intent === 'browser' && BROWSER_CONTROL.test(text) && !hasAny(tools, ['browse_open', 'browse_click', 'browse_click_text', 'browse_type', 'browse_fill', 'screen_click', 'screen_look', 'screen_type', 'screen_key', 'screen_window', 'screen_clipboard', 'screen_launch'])) {
    if (platform === 'web') {
      return 'Browser control is not available on the web build. Open the site in your own browser, or use web search and read link to gather the page text.';
    }
    return 'Browser control is not available on this build. Open the site in your own browser and ask a person to do the clicking step.';
  }
  if (intent === 'code' && /\b(edit|fix|implement|refactor|build|change|write\s+code|run\s+(?:the\s+)?tests?)\b/i.test(text)
    && !hasAny(tools, ['coding_task', 'debug_code', 'run_code', 'run_checks', 'search_code', 'run_shell'])) {
    return 'Code changes need a coding chat with the Coder agent. Open a coding project and ask the Coder to make this change.';
  }
  return null;
}

function planFor(intent: AgentPreflightIntent, parts: string[]): string[] {
  if (parts.length >= 2) return parts.map((part) => clip(part, MAX_PLAN_STEP));
  const plans: Record<AgentPreflightIntent, string[]> = {
    research: [
      'Find and read reliable sources for the question.',
      'Compare the sources and note gaps or disagreements.',
      'Write the answer or artifact with citations and dates.',
      'Check the result and report open items.',
    ],
    artifact: [
      'Collect the inputs and details the result needs.',
      'Create the requested file or document.',
      'Check the result and revise it if needed.',
      'Report the saved file and any remaining items.',
    ],
    code: [
      'Inspect the project and plan the code change.',
      'Make the change and run the tests or checks.',
      'Review the diff and report the result and limits.',
    ],
    browser: [
      'Open the page and check its current state.',
      'Do the requested steps, asking before risky actions.',
      'Verify the page state before reporting the result.',
    ],
    email: [
      'Read the messages needed for the request.',
      'Draft the reply or prepare the send for approval.',
      'Report what was sent or left as a draft.',
    ],
    general: [
      'Understand the request and gather the needed inputs.',
      'Complete each requested step with the offered tools.',
      'Check the result and report what is done and what is left.',
    ],
  };
  return plans[intent];
}

/** Plain words for the separate Start run prompt that background or costly Agent Mode work needs. */
export function agentConsentMessage(preflight: Pick<AgentPreflight, 'backgroundRequested' | 'costlyRequested' | 'plan'>): string {
  const parts: string[] = [];
  if (preflight.backgroundRequested) parts.push('run in the background or keep working while the app is closed');
  if (preflight.costlyRequested) parts.push('use paid, cloud or possibly expensive resources');
  const reason = parts.length ? `asks to ${parts.join(' and to ')}` : 'needs your confirmation before it starts';
  const steps = preflight.plan?.length
    ? `\n\nPlanned steps:\n${preflight.plan.map((step, index) => `${index + 1}. ${step}`).join('\n')}`
    : '';
  return `This Agent Mode request ${reason}. No work has started. Press Start run only if you agree to let it run and use those resources.${steps}`;
}

function consentFlags(text: string, approved?: boolean): Pick<AgentPreflight, 'backgroundRequested' | 'costlyRequested' | 'requiresConsent' | 'consentNeeded'> {
  const backgroundRequested = BACKGROUND_WORDS.test(text);
  const costlyRequested = COSTLY_WORDS.test(text);
  const requiresConsent = backgroundRequested || costlyRequested;
  return { backgroundRequested, costlyRequested, requiresConsent, consentNeeded: requiresConsent && approved !== true };
}

/** Android handoff offered by Agent Mode; other builds have no Android share-sheet handoff. */
function handoffFor(input: AgentPreflightInput, text: string): AgentHandoff | null {
  if (!input.agentMode || !text) return null;
  return androidHandoffFor(text, input.platform);
}

/** Classifies one Agent Mode request without side effects. Pure. */
export function preflightAgentRequest(input: AgentPreflightInput): AgentPreflight {
  const text = (input.text ?? '').trim();
  const intent = text ? detectIntent(text) : 'general';
  const capabilityBlocker = text && input.agentMode ? blockerFor(intent, input, text) : null;
  const handoff = handoffFor(input, text);
  const parts = splitStepText(text);
  const actions = distinctActions(text);
  const explicitSequence = EXPLICIT_SEQUENCE.test(text);
  const multiStep = parts.length >= 2 || actions.length >= 3 || (actions.length >= 2 && explicitSequence);
  const consent = consentFlags(text, input.consentApproved);
  const plan = input.agentMode && !capabilityBlocker && multiStep ? planFor(intent, parts) : [];
  const consentBlocker = input.agentMode && consent.consentNeeded ? agentConsentMessage({ ...consent, plan }) : null;
  const blocker = capabilityBlocker ?? consentBlocker;
  const shouldManage = input.agentMode && !input.hasGoal && !blocker && multiStep;
  const remote = input.remote === true;
  return {
    shouldManage,
    goalText: clip(`Complete the requested task: ${text}`, MAX_GOAL_TEXT),
    plan: shouldManage ? plan : [],
    intent,
    blocker,
    ...consent,
    sideEffectRequested: SIDE_EFFECT_WORDS.test(text),
    maxRounds: remote ? 12 : 6,
    maxToolCalls: remote ? 30 : 14,
    handoff,
  };
}

/** Tool arguments for a goal prepared by the preflight. Only called when shouldManage is true. */
export function preflightGoalArgs(preflight: AgentPreflight): Record<string, unknown> {
  return {
    action: 'set',
    text: preflight.goalText,
    maxRounds: preflight.maxRounds,
    maxToolCalls: preflight.maxToolCalls,
    maxDurationMinutes: 60,
    managed: true,
    plan: preflight.plan,
  };
}

/** Extra system guidance for a turn with a managed plan. Kept out of the visible chat history. */
export function managedPlanNote(preflight: AgentPreflight): string {
  if (!preflight.plan.length) return '';
  const steps = preflight.plan.map((step, index) => `${index + 1}. ${step}`).join('\n');
  return [
    `MANAGED AGENT RUN: a plan with ${preflight.plan.length} steps was prepared from the person's request.`,
    steps,
    `The run must stay inside its budget (${preflight.maxRounds} rounds, ${preflight.maxToolCalls} tool calls).`,
    'Use tools to do each step and check the real result. Do not claim work that did not happen.',
    'External sends, purchases, deletes, financial changes and credential sharing still need the person\'s approval.',
    'When the work is done, call the goal tool with action "complete" and give proof and evidence. If a real blocker stops work, call it with action "blocked" and a plain reason.',
  ].join('\n');
}

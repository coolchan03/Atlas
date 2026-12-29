/**
 * Improve prompt logic, kept pure so every rule is tested without a device or model:
 * - when the inline shortcut shows (Auto / Always / Menu only),
 * - how rewrite instructions protect quoted text, code, file names, measurements and limits,
 * - how a proposal is parsed, its open questions flagged and stale drafts guarded,
 * - how the image presets (Realistic, Cartoon, Anime, Custom) keep subject, count and exclusions.
 * No function here calls a model or sends a message.
 */
import type { ImageModeState, Message } from '../types';

export type ImproveMode = 'auto' | 'always' | 'menu';
export type PromptActionId = 'better' | 'organize' | 'grammar' | 'shorter' | 'longer' | 'formal' | 'friendly' | 'confident' | 'simple';
export type ImagePromptStyle = 'original' | 'realistic' | 'cartoon' | 'anime' | 'custom';

export interface PromptAction {
  id: PromptActionId;
  label: string;
  instruction: string;
}

export const INLINE_IMPROVE_MIN_CHARS = 120;
export const INLINE_IMPROVE_MIN_LINES = 2;

export const IMPROVE_MODES: readonly ImproveMode[] = ['auto', 'always', 'menu'];
export const IMPROVE_MODE_LABELS: Record<ImproveMode, string> = {
  auto: 'Auto', always: 'Always', menu: 'Menu only',
};
export const IMPROVE_MODE_HINTS: Record<ImproveMode, string> = {
  auto: 'Shows after 120 characters, two lines, or in image mode.',
  always: 'Shows for every non-empty draft.',
  menu: 'Shows only in the menu and the full editor.',
};

/** Turns what the person typed into a clear prompt for an AI, without answering it or adding facts. */
export const IMPROVE_PROMPT = 'Rewrite it as a clear, complete request to an AI assistant, written as the user (first person). Say the goal first, then the context the user gave, any limits, and the form the answer should take (for example a numbered list, a table or code). Keep every fact the user gave and add no new facts. Where something important is missing, add a short placeholder in square brackets, like [your city]. Do not answer the request.';

/** Fix grammar, untangle instructions, and organize goal, inputs, constraints and output where useful. */
export const ORGANIZE_PROMPT = 'Fix grammar and spelling, and untangle the instructions. Where useful, organize the request under these short headings: Goal, Inputs, Constraints, Output. Keep every fact, file name, number, quote and limit the user gave. Add no new facts. Keep negations (no, not, never, without) and any limits exactly. Do not answer the request. If a point is unclear, do not guess: list it at the end under a separate line that starts with "Ambiguities:".';

/** The rules every rewrite uses so important details survive. */
export const PROTECTION_RULES = 'Rules: keep every fact, quote, code block, inline code, file name, number, measurement, date, link, attached reference and negation (no, not, never, without) from the user\'s text. Do not answer the request or add facts. If something is unclear, do not guess it: list it at the end on a separate line that starts with "Ambiguities:" followed by short lines. Reply with ONLY the rewritten text, without quotes or explanations.';

export const ACTIONS: PromptAction[] = [
  { id: 'better', label: 'Better prompt for the AI', instruction: IMPROVE_PROMPT },
  { id: 'organize', label: 'Organize for AI', instruction: ORGANIZE_PROMPT },
  { id: 'grammar', label: 'Fix grammar & spelling', instruction: 'Fix grammar, spelling and punctuation. Keep the wording and meaning otherwise the same.' },
  { id: 'shorter', label: 'Shorter', instruction: 'Make it shorter and clearer. Keep the meaning.' },
  { id: 'longer', label: 'Longer / more detail', instruction: 'Expand it with a bit more detail, in the same voice.' },
  { id: 'formal', label: 'More formal', instruction: 'Rewrite it in a polite, professional tone.' },
  { id: 'friendly', label: 'Friendlier', instruction: 'Rewrite it in a warm, friendly, casual tone.' },
  { id: 'confident', label: 'More confident', instruction: 'Rewrite it to sound more confident and direct, without being rude.' },
  { id: 'simple', label: 'Simpler words', instruction: 'Rewrite it with simple everyday words.' },
];

export const IMAGE_PROMPT_STYLES: ReadonlyArray<{ id: ImagePromptStyle; label: string }> = [
  { id: 'original', label: 'Original' },
  { id: 'realistic', label: 'Realistic' },
  { id: 'cartoon', label: 'Cartoon' },
  { id: 'anime', label: 'Anime' },
  { id: 'custom', label: 'Custom' },
];

export const DEFAULT_CUSTOM_IMAGE_PRESET = '{subject}, cinematic lighting, rich detail, sharp focus. {exclusions}';

export function normalizeImproveMode(value: unknown): ImproveMode {
  return value === 'always' || value === 'menu' ? value : 'auto';
}

export function actionById(id: PromptActionId | undefined): PromptAction {
  return ACTIONS.find((action) => action.id === id) ?? ACTIONS[0];
}

export function countNonEmptyLines(text: string): number {
  return text.split(/\r?\n/).filter((line) => line.trim().length > 0).length;
}

/** Image mode is on when the composer is forced to make a picture. */
export function isImageModeActive(imageMode: ImageModeState): boolean {
  return imageMode === 'force';
}

/** True when the composer should show its inline Improve prompt shortcut. It never starts inference by itself. */
export function shouldShowInlineImprove(input: { text: string; mode: ImproveMode; imageMode: ImageModeState }): boolean {
  const trimmed = input.text.trim();
  if (!trimmed) return false;
  if (input.mode === 'menu') return false;
  if (input.mode === 'always') return true;
  if (isImageModeActive(input.imageMode)) return true;
  return trimmed.length >= INLINE_IMPROVE_MIN_CHARS || countNonEmptyLines(input.text) >= INLINE_IMPROVE_MIN_LINES;
}

export function buildImproveMessages(source: string, actionId: PromptActionId): Message[] {
  const action = actionById(actionId);
  return [
    { id: 'improve-system', role: 'system', content: `You rewrite the user's text. ${action.instruction} ${PROTECTION_RULES}`, timestamp: 0 },
    { id: 'improve-user', role: 'user', content: source, timestamp: 0 },
  ];
}

// ─── Details that must survive a rewrite ────────────────────────────────────

const FILE_EXT = 'tsx?|jsx?|json|jsonl|md|txt|csv|tsv|pdf|docx?|xlsx?|pptx?|png|jpe?g|gif|webp|svg|zip|gguf|onnx|litertlm|py|java|kt|kts|swift|html?|css|scss|ya?ml|toml|sh|ps1|bat|ini|log|xml';
const MEASURE_UNITS = 'mm|cm|km|kg|mg|ml|GB|MB|KB|TB|ms|px|dp|pt|ft|lb|oz|°C|°F|%|hours?|hrs?|min|days?|weeks?|months?|years?';
const MEASURE_RE = new RegExp(`\\b\\d+(?:[.,]\\d+)?\\s?(?:${MEASURE_UNITS})(?:\\b|(?=\\s|$|[,.;:)]))`, 'gi');
const SHORT_MEASURE_RE = /\b\d+(?:[.,]\d+)?\s(?:m|g|s|h|L)\b/g;
const NEGATION_RE = /\b(?:no|not|never|without|avoid|don't|do not|must not|should not|cannot|can't|except|excluding)\b[^.,;\n]{0,60}/gi;

function uniqueTrimmed(items: string[]): string[] {
  const out: string[] = [];
  for (const item of items) {
    const t = item.trim().replace(/[.\s]+$/, '');
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}

function matches(source: string, re: RegExp): string[] {
  return source.match(re) ?? [];
}

/** Code, quotes, links, file names and measurements the rewrite must keep, plus the limits (negations). */
export function extractProtectedDetails(source: string): { exact: string[]; limits: string[] } {
  const exact: string[] = [];
  const fences = matches(source, /```[\s\S]*?```/g);
  const restAfterFences = source.replace(/```[\s\S]*?```/g, ' ');
  const inline = matches(restAfterFences, /`[^`\n]+`/g);
  const restAfterInline = restAfterFences.replace(/`[^`\n]+`/g, ' ');
  const doubleQuoted = matches(restAfterInline, /"[^"\n]+"|“[^”\n]+”/g);
  const singleQuoted = matches(restAfterInline, /(?:^|[\s(])'[^'\n]{2,}'(?=[\s).,;:!?]|$)/g).map((s) => s.trim());
  const links = matches(source, /https?:\/\/[^\s)]+/g);
  const files = matches(source, new RegExp(`\\b[\\w./-]+\\.(?:${FILE_EXT})\\b`, 'gi'));
  const measures = matches(source, MEASURE_RE).concat(matches(source, SHORT_MEASURE_RE));
  const refs = matches(source, /@[\w./-]+/g);
  exact.push(...fences, ...inline, ...doubleQuoted, ...singleQuoted, ...links, ...files, ...measures, ...refs);
  const limits = uniqueTrimmed(matches(source, NEGATION_RE));
  return { exact: uniqueTrimmed(exact), limits };
}

function normalizeForCompare(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim();
}

function isExactDetailKept(detail: string, proposed: string): boolean {
  const haystack = normalizeForCompare(proposed);
  const quoted = detail.match(/^(?:"([^"]+)"|“([^”]+)”|'([^']+)')$/);
  if (quoted) {
    const inner = quoted[1] ?? quoted[2] ?? quoted[3] ?? '';
    return haystack.includes(normalizeForCompare(inner));
  }
  return haystack.includes(normalizeForCompare(detail));
}

/**
 * Adds back any quoted text, code, file name, measurement, link or limit that the model dropped.
 * Nothing is silently lost: missing details are appended under a short "Keep" line and reported.
 */
export function enforceProtectedDetails(source: string, proposed: string): { text: string; missingExact: string[]; missingLimits: string[] } {
  const trimmed = proposed.trim();
  if (!trimmed) return { text: source.trim(), missingExact: [], missingLimits: [] };
  const { exact, limits } = extractProtectedDetails(source);
  const missingExact = exact.filter((detail) => !isExactDetailKept(detail, trimmed));
  const missingLimits = limits.filter((limit) => !normalizeForCompare(trimmed).includes(normalizeForCompare(limit)));
  if (!missingExact.length && !missingLimits.length) return { text: trimmed, missingExact, missingLimits };
  const lines: string[] = [];
  const codeFences = missingExact.filter((detail) => detail.startsWith('```'));
  const inlineDetails = missingExact.filter((detail) => !detail.startsWith('```'));
  if (inlineDetails.length) lines.push(`Keep these details unchanged: ${inlineDetails.join(', ')}.`);
  if (missingLimits.length) lines.push(`Keep these limits: ${missingLimits.join('; ')}.`);
  for (const fence of codeFences) lines.push(fence);
  return { text: `${trimmed}\n\n${lines.join('\n')}`, missingExact, missingLimits };
}

const LEAD_IN_PATTERNS: RegExp[] = [
  /^(?:sure|okay|ok|certainly)[,.!]?\s+(?:here(?:'s| is)\s+)?(?:the|your|an?)\s+(?:rewritten|improved|revised|updated|organized|clearer|polished|better)\s+(?:prompt|text|request|version|wording)\s*[:\-–—]\s*/i,
  /^here(?:'s| is)\s+(?:the|your|an?)\s+(?:rewritten|improved|revised|updated|organized|clearer|polished|better)\s+(?:prompt|text|request|version|wording)\s*[:\-–—]\s*/i,
  /^(?:rewritten|improved|revised|updated|organized|polished)\s+(?:prompt|text|request|version|wording)\s*[:\-–—]\s*/i,
];

/** Removes a code fence that wraps the whole reply, so real code inside the reply stays intact. */
function stripOuterCodeFence(text: string): string {
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```[\w-]*[ \t]*\r?\n([\s\S]*?)\r?\n```$/);
  return fenced && fenced[1].trim() ? fenced[1].trim() : trimmed;
}

function stripOuterQuotes(text: string): string {
  const trimmed = text.trim();
  const quoted = trimmed.match(/^["“]([\s\S]*)["”]$/);
  return quoted ? quoted[1].trim() : trimmed;
}

/** Removes common chatty lead-ins ("Here is the rewritten prompt: …") without touching the request itself. */
function stripLeadIn(text: string): string {
  let out = text.trim();
  for (let pass = 0; pass < 3; pass++) {
    let next = out;
    for (const pattern of LEAD_IN_PATTERNS) {
      const match = next.match(pattern);
      const rest = match ? next.slice(match[0].length).trim() : '';
      if (match && rest) { next = rest; break; }
    }
    if (next === out) break;
    out = next;
  }
  return out;
}

function cleanRewrite(text: string): string {
  let out = text.trim();
  for (let pass = 0; pass < 2; pass++) {
    const before = out;
    out = stripOuterCodeFence(stripOuterQuotes(stripLeadIn(stripOuterCodeFence(out))));
    if (out === before) break;
  }
  return out.trim();
}

/** Splits the model reply into the rewrite and its "Ambiguities:" list. Strips thinking, outer fences, lead-ins and outer quotes. */
export function parseImproveOutput(raw: string): { text: string; ambiguities: string[] } {
  const withoutThink = (raw ?? '').replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<think>[\s\S]*$/i, '').trim();
  const cleaned = cleanRewrite(stripOuterCodeFence(withoutThink));
  let main = cleaned;
  let ambiguityBlock = '';
  const match = cleaned.match(/(?:^|\n)\s*(?:[-*]\s*)?(?:\*{1,2})?(?:ambiguities|open questions|unclear points|questions)(?:\*{1,2})?\s*:\s*(?:\*{1,2})?\s*([\s\S]*)$/i);
  if (match && match.index !== undefined) {
    main = cleaned.slice(0, match.index);
    ambiguityBlock = match[1];
  }
  main = cleanRewrite(main);
  const ambiguities = ambiguityBlock
    .split(/\n|;/)
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').replace(/^\*{1,2}|\*{1,2}$/g, '').trim())
    .filter(Boolean);
  return { text: main, ambiguities };
}

/** Open questions worth showing beside the proposal: model notes, placeholders and very short requests. */
export function findAmbiguities(input: { source: string; proposed: string; existing?: string[] }): string[] {
  const out: string[] = [];
  const add = (item: string) => { const t = item.trim(); if (t && !out.includes(t)) out.push(t); };
  for (const item of input.existing ?? []) add(item);
  const placeholders = input.proposed.match(/\[[^\]\n]{1,40}\]/g) ?? [];
  for (const holder of placeholders) add(`Fill in: ${holder}`);
  const words = input.source.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 2 && input.source.trim().length < 20) add('The request is short. Check that the goal and the output are clear.');
  return out;
}

export interface ImproveProposal {
  baseText: string;
  text: string;
  actionId: PromptActionId;
  ambiguities: string[];
  keptDetails: boolean;
}

/** Turns a raw model reply into a safe proposal bound to the draft it was made from. */
export function buildImproveProposal(input: { source: string; raw: string; actionId: PromptActionId }): ImproveProposal {
  const parsed = parseImproveOutput(input.raw);
  const enforced = enforceProtectedDetails(input.source, parsed.text || input.source);
  const ambiguities = findAmbiguities({ source: input.source, proposed: enforced.text, existing: parsed.ambiguities });
  const keptDetails = enforced.missingExact.length > 0 || enforced.missingLimits.length > 0;
  return { baseText: input.source, text: enforced.text, actionId: input.actionId, ambiguities, keptDetails };
}

/** A proposal may only be applied while the draft is still the text it was made from. */
export function isProposalStale(baseText: string, currentText: string): boolean {
  return baseText !== currentText;
}

// ─── Image mode presets ──────────────────────────────────────────────────────

const WINTER_RE = /\b(?:snow|snowy|winter|ice|icy|frost|frosty|frozen|blizzard)\b/i;
const ANIMAL_RE = /\b(?:fox|foxes|dog|dogs|puppy|puppies|cat|cats|kitten|kittens|wolf|wolves|bear|bears|bird|birds|horse|horses|deer|lion|lions|tiger|tigers|rabbit|rabbits|elephant|elephants|panda|pandas|animal|animals)\b/i;
const EXCLUSION_START_RE = /^(?:no|not|never|without|avoid|exclude|excluding|except)\b/i;

function capitalizeFirst(text: string): string {
  const t = text.trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
}

/** Splits "two red foxes in snow, no buildings" into the subject phrase and its exclusions. */
export function splitImagePrompt(text: string): { subject: string; exclusions: string[] } {
  const segments = text.split(/[,;\n]+/).map((part) => part.trim().replace(/[.\s]+$/, '')).filter(Boolean);
  const exclusions: string[] = [];
  const subjectParts: string[] = [];
  for (const segment of segments) {
    if (EXCLUSION_START_RE.test(segment)) exclusions.push(capitalizeFirst(segment));
    else subjectParts.push(segment);
  }
  const subject = subjectParts.join(', ').trim();
  return subject ? { subject, exclusions } : { subject: text.trim().replace(/[.\s]+$/, ''), exclusions: [] };
}

function styleTail(style: Exclude<ImagePromptStyle, 'original' | 'custom'>, subject: string): string {
  const winter = WINTER_RE.test(subject);
  const animal = ANIMAL_RE.test(subject);
  if (style === 'cartoon') return 'rounded silhouettes, expressive faces, clean outlines and flat warm colors';
  if (style === 'anime') {
    return winter
      ? 'fine linework, cel shading, blue reflected light and a painted winter landscape'
      : 'fine linework, cel shading, soft reflected light and a painted background';
  }
  const light = winter ? 'natural winter light' : 'soft natural light';
  const detail = animal ? 'fine fur detail' : 'fine detail';
  const shot = animal ? 'eye-level wildlife photograph' : 'eye-level photograph';
  return `${light}, ${detail}, ${shot}`;
}

function joinPromptParts(subject: string, tail: string, exclusions: string[]): string {
  const cleanSubject = capitalizeFirst(subject).replace(/[.\s]+$/, '');
  const cleanTail = tail.trim().replace(/[.\s]+$/, '');
  const head = cleanTail ? `${cleanSubject}, ${cleanTail}` : cleanSubject;
  const exclusionText = exclusions.join('. ').replace(/[.\s]+$/, '');
  const tailText = exclusionText ? ` ${capitalizeFirst(exclusionText)}.` : '';
  return `${head}.${tailText}`;
}

/** Realistic, Cartoon or Anime wording that keeps the subject, count, action and exclusions. */
export function resolveStylePrompt(text: string, style: Exclude<ImagePromptStyle, 'original' | 'custom'>): string {
  const { subject, exclusions } = splitImagePrompt(text);
  return joinPromptParts(subject, styleTail(style, subject), exclusions);
}

/** Fills an editable Custom preset. {subject} and {exclusions} are optional; both are kept if absent. */
export function resolveCustomPrompt(text: string, template?: string | null): string {
  const { subject, exclusions } = splitImagePrompt(text);
  const subjectText = capitalizeFirst(subject).replace(/[.\s]+$/, '');
  const exclusionText = exclusions.join('. ').replace(/[.\s]+$/, '');
  const raw = (template ?? '').trim() || DEFAULT_CUSTOM_IMAGE_PRESET;
  const hasSubject = /\{subject\}/i.test(raw);
  const hasExclusions = /\{exclusions\}/i.test(raw);
  let out = raw.replace(/\{subject\}/gi, subjectText).replace(/\{exclusions\}/gi, exclusionText);
  if (!hasSubject) out = out ? `${subjectText}, ${out.replace(/^[,\s]+/, '')}` : subjectText;
  if (exclusionText && !hasExclusions) out = `${out.replace(/[.\s]+$/, '')}. ${exclusionText}`;
  out = out.replace(/\s+,/g, ',').replace(/,\s*,/g, ',').replace(/\s+\./g, '.').replace(/\.{2,}/g, '.').replace(/\s{2,}/g, ' ').trim();
  if (out && !/[.!?]$/.test(out)) out += '.';
  return out;
}

/** The final wording for the chosen image style. Original returns the typed text unchanged. */
export function resolveImagePrompt(input: { text: string; style: ImagePromptStyle; customTemplate?: string | null }): string {
  if (input.style === 'original') return input.text.trim();
  if (input.style === 'custom') return resolveCustomPrompt(input.text, input.customTemplate);
  return resolveStylePrompt(input.text, input.style);
}

export function customPresetKey(imageModelId?: string | null): string {
  return imageModelId || 'default';
}

export function customImagePreset(presets: Record<string, string> | undefined | null, imageModelId?: string | null): string {
  const key = customPresetKey(imageModelId);
  const saved = presets && typeof presets[key] === 'string' ? presets[key] : '';
  return saved || DEFAULT_CUSTOM_IMAGE_PRESET;
}

/** Returns the next presets map with one image model's custom preset updated (empty resets to the default). */
export function withCustomImagePreset(
  presets: Record<string, string> | undefined | null,
  imageModelId: string | null | undefined,
  template: string,
): Record<string, string> {
  const key = customPresetKey(imageModelId);
  const next: Record<string, string> = { ...(presets ?? {}) };
  const clean = template.trim();
  if (clean && clean !== DEFAULT_CUSTOM_IMAGE_PRESET) next[key] = clean;
  else delete next[key];
  return next;
}

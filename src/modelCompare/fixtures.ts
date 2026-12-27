/**
 * Fixed comparison fixtures with known checks. The checks are deterministic where the answer has one clear
 * form (a city, a number, JSON fields, a tool call). Open answers stay manual: the screen shows the answer
 * and asks the person to judge it, so no score is made up.
 */
import type { CompareFixture } from './types';

export const MAX_FIXTURE_PROMPT_CHARS = 1000;
export const MAX_FIXTURES = 8;
export const MIN_FIXTURE_TOKENS = 16;
export const MAX_FIXTURE_TOKENS = 256;
export const DEFAULT_FIXTURE_TOKENS = 120;

export const BUILTIN_FIXTURES: CompareFixture[] = [
  {
    id: 'factual-capital',
    title: 'Short fact',
    prompt: 'What is the capital city of Australia? Answer with the city name only.',
    maxTokens: 24,
    check: { kind: 'contains-any', expected: ['Canberra'] },
    builtIn: true,
  },
  {
    id: 'arithmetic',
    title: 'Arithmetic',
    prompt: 'What is 17 multiplied by 23? Answer with the number only.',
    maxTokens: 24,
    check: { kind: 'numeric', expected: 391 },
    builtIn: true,
  },
  {
    id: 'logic',
    title: 'Simple logic',
    prompt: 'If every bloom is a raven and this bird is a bloom, is this bird a raven? Answer yes or no.',
    maxTokens: 24,
    check: { kind: 'contains-any', expected: ['yes'] },
    builtIn: true,
  },
  {
    id: 'instruction-json',
    title: 'Follow a format',
    prompt: 'Reply with only a JSON object with these keys: "status": "ok" and "count": 3. No other text.',
    maxTokens: 48,
    check: { kind: 'json-fields', fields: { status: 'ok', count: 3 } },
    builtIn: true,
  },
  {
    id: 'structured-tool',
    title: 'Structured tool call',
    prompt: 'A tool named calculator takes {"expression": "..."}. For 6 times 7, reply with only JSON: {"tool": "calculator", "arguments": {"expression": "6*7"}}.',
    maxTokens: 64,
    check: { kind: 'tool-call', tool: 'calculator', expectedExpression: '6*7' },
    builtIn: true,
  },
];

/** Clamps the fixture token cap so a comparison cannot ask for a long reply. Pure. */
export function clampMaxTokens(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_FIXTURE_TOKENS;
  return Math.min(MAX_FIXTURE_TOKENS, Math.max(MIN_FIXTURE_TOKENS, Math.floor(value)));
}

/** Shortens a typed prompt to the comparison limit. Pure. */
export function capPrompt(prompt: string): string {
  return prompt.replace(/\s+/g, ' ').trim().slice(0, MAX_FIXTURE_PROMPT_CHARS);
}

/**
 * Makes a custom fixture from what the person typed. Without an expected phrase it is a manual check;
 * with one it checks that the reply contains the phrase. Pure.
 */
export function makeCustomFixture(input: { id: string; title: string; prompt: string; expected?: string }): CompareFixture {
  const title = input.title.replace(/\s+/g, ' ').trim().slice(0, 60) || 'My prompt';
  const prompt = capPrompt(input.prompt);
  const expected = (input.expected ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
  return {
    id: input.id,
    title,
    prompt,
    maxTokens: DEFAULT_FIXTURE_TOKENS,
    check: expected ? { kind: 'contains-any', expected: [expected] } : { kind: 'manual' },
    builtIn: false,
  };
}

/** True when a custom fixture can be added: a prompt is present and the list has room. Pure. */
export function canAddCustomFixture(current: readonly CompareFixture[], prompt: string): boolean {
  return current.length < MAX_FIXTURES && capPrompt(prompt).length > 0;
}

function fieldPairs(fields: Record<string, string | number | boolean>): string {
  return Object.entries(fields).map(([key, value]) => `${key}=${String(value)}`).join(', ');
}

/** The overview of a fixture's check for the match list. Pure. */
export function describeCheck(check: CompareFixture['check']): string {
  switch (check.kind) {
    case 'contains-any': return `Reply contains: ${check.expected.join(' or ')}`;
    case 'numeric': return `Reply has the number ${check.expected}`;
    case 'json-fields': return `JSON fields match: ${fieldPairs(check.fields)}`;
    case 'tool-call': return `JSON calls ${check.tool} with ${check.expectedExpression}`;
    default: return 'Manual review: judge the answer yourself';
  }
}

/**
 * Deterministic checks for comparison fixtures. These check only the fixture's known answer shape;
 * open answers remain manual review. Pure: no model calls, no network, no storage.
 */
import type { CheckVerdict, CompareFixture, FixtureCheck } from './types';

const normalize = (text: string): string => text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

function hasWholePhrase(text: string, phrase: string): boolean {
  const hay = ` ${normalize(text)} `;
  const needle = normalize(phrase);
  if (!needle) return false;
  return hay.includes(` ${needle} `);
}

function numbersIn(text: string): number[] {
  return (text.match(/-?\d[\d,]*(?:\.\d+)?/g) ?? []).map((raw) => Number(raw.replace(/,/g, ''))).filter((n) => Number.isFinite(n));
}

/** Reads a JSON object from a reply, allowing a surrounding Markdown code fence. Null when it is not JSON. */
export function parseJsonObject(text: string): Record<string, unknown> | null {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  const candidates = [trimmed];
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start >= 0 && end > start) candidates.push(trimmed.slice(start, end + 1));
  for (const candidate of candidates) {
    try {
      const parsed: unknown = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    } catch {
      // try the next candidate
    }
  }
  return null;
}

function checkContainsAny(text: string, expected: string[]): CheckVerdict {
  if (!text.trim()) return { status: 'fail', reason: 'The model returned no text.' };
  const found = expected.find((word) => hasWholePhrase(text, word));
  return found
    ? { status: 'pass', reason: `Found "${found}".` }
    : { status: 'fail', reason: `Expected one of: ${expected.join(', ')}.` };
}

function checkNumeric(text: string, expected: number): CheckVerdict {
  const values = numbersIn(text);
  if (!values.length) return { status: 'fail', reason: `No number found; expected ${expected}.` };
  if (values.includes(expected)) return { status: 'pass', reason: `Found ${expected}.` };
  return { status: 'fail', reason: `Found ${values.slice(0, 3).join(', ')}; expected ${expected}.` };
}

function fieldMatches(actual: unknown, expected: string | number | boolean): boolean {
  if (typeof expected === 'number') return Number(actual) === expected && actual !== '' && actual !== null && typeof actual !== 'boolean';
  if (typeof expected === 'boolean') return actual === expected;
  return typeof actual === 'string' && actual.trim().toLowerCase() === expected.trim().toLowerCase();
}

function checkJsonFields(text: string, fields: Record<string, string | number | boolean>): CheckVerdict {
  const parsed = parseJsonObject(text);
  if (!parsed) return { status: 'fail', reason: 'No JSON object could be read from the reply.' };
  const wrong = Object.entries(fields).filter(([key, expected]) => !Object.prototype.hasOwnProperty.call(parsed, key) || !fieldMatches(parsed[key], expected));
  if (!wrong.length) return { status: 'pass', reason: 'All expected JSON fields match.' };
  const names = wrong.map(([key]) => key).join(', ');
  return { status: 'fail', reason: `JSON field mismatch: ${names}.` };
}

function normalizeExpression(value: string): string {
  return value.replace(/[×x]/gi, '*').replace(/\s+/g, '');
}

function checkToolCall(text: string, tool: string, expectedExpression: string): CheckVerdict {
  const parsed = parseJsonObject(text);
  if (!parsed) return { status: 'fail', reason: 'No JSON object could be read from the reply.' };
  if (parsed.tool !== tool) return { status: 'fail', reason: `Expected tool "${tool}".` };
  const args = parsed.arguments;
  if (!args || typeof args !== 'object' || Array.isArray(args)) return { status: 'fail', reason: 'Missing arguments object.' };
  const expression = (args as Record<string, unknown>).expression;
  if (typeof expression !== 'string') return { status: 'fail', reason: 'Missing expression text.' };
  if (normalizeExpression(expression) !== normalizeExpression(expectedExpression)) {
    return { status: 'fail', reason: `Expected expression ${expectedExpression}.` };
  }
  return { status: 'pass', reason: `Called ${tool} with expression ${expectedExpression}.` };
}

/** Runs the fixture's check. Never guesses a score for an open answer: that stays manual. */
export function checkFixtureAnswer(fixture: CompareFixture, text: string): CheckVerdict {
  const check: FixtureCheck = fixture.check;
  if (check.kind === 'contains-any') return checkContainsAny(text, check.expected);
  if (check.kind === 'numeric') return checkNumeric(text, check.expected);
  if (check.kind === 'json-fields') return checkJsonFields(text, check.fields);
  if (check.kind === 'tool-call') return checkToolCall(text, check.tool, check.expectedExpression);
  return { status: 'manual', reason: 'Read the answer and judge it yourself.' };
}

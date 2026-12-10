/**
 * Recomputes the arithmetic a reply states ("12 + 30 = 45", "$4.50 x 3 = 13.50") in code, so a wrong total is caught
 * before the person acts on it. The model is never asked whether its own sum is right. Pure.
 */

export interface ArithmeticMismatch {
  /** The sentence as written, without the currency sign. */
  expression: string;
  stated: number;
  computed: number;
}

const OPERAND = String.raw`[$£€]?\d[\d,]*(?:\.\d+)?`;
// "x" as multiplication only counts between spaces, so "2x3" in prose is skipped.
const OPERATOR = String.raw`(?:[+\-−–×*/÷]|(?<=\s)x(?=\s))`;
// Two or more operands joined by operators, then "=" and the stated result.
const EQUATION = new RegExp(String.raw`((?:${OPERAND})(?:\s*${OPERATOR}\s*(?:${OPERAND}))+)\s*=\s*([$£€]?\d[\d,]*(?:\.\d+)?)(?![\d.])`, 'g');
const TOKEN = new RegExp(String.raw`(${OPERAND})|(${OPERATOR})`, 'g');

const toNumber = (raw: string): number => Number(raw.replace(/[$£€,]/g, ''));
const decimalsOf = (raw: string): number => (raw.split('.')[1] ?? '').length;

/** Evaluates operands and operators with the usual precedence (× and ÷ first). Undefined when it divides by zero. */
function evaluate(values: number[], ops: string[]): number | undefined {
  const terms: number[] = [values[0]];
  const additive: string[] = [];
  for (let i = 0; i < ops.length; i += 1) {
    const op = ops[i];
    const next = values[i + 1];
    if (op === '×' || op === 'x' || op === '*' || op === '/' || op === '÷') {
      const last = terms.length - 1;
      if ((op === '/' || op === '÷') && next === 0) return undefined;
      terms[last] = op === '/' || op === '÷' ? terms[last] / next : terms[last] * next;
    } else {
      additive.push(op);
      terms.push(next);
    }
  }
  return terms.reduce((sum, term, i) => (i === 0 ? term : (additive[i - 1] === '+' ? sum + term : sum - term)), 0);
}

/** Pulls the operands and operators of one equation, in order. */
function tokenize(expression: string): { values: number[]; ops: string[] } {
  const values: number[] = [];
  const ops: string[] = [];
  for (const match of expression.matchAll(TOKEN)) {
    if (match[1]) values.push(toNumber(match[1]));
    else if (match[2]) ops.push(match[2]);
  }
  return { values, ops };
}

/** Checks each stated equation. A result is right when it is within half a unit of its last written decimal place (so 10 / 3 = 3.33 passes). */
export function findArithmeticMismatches(text: string): ArithmeticMismatch[] {
  const mismatches: ArithmeticMismatch[] = [];
  for (const match of text.matchAll(EQUATION)) {
    const [whole, left, right] = match;
    const { values, ops } = tokenize(left);
    if (values.length < 2 || ops.length !== values.length - 1) continue;
    const computed = evaluate(values, ops);
    const stated = toNumber(right);
    if (computed === undefined || !Number.isFinite(stated)) continue;
    const tolerance = 0.5 * 10 ** -decimalsOf(right) + 1e-9;
    if (Math.abs(computed - stated) > tolerance) {
      mismatches.push({ expression: whole.replace(/[$£€]/g, '').replace(/\s+/g, ' ').trim(), stated, computed: Math.round(computed * 1e6) / 1e6 });
    }
  }
  return mismatches;
}

/**
 * What models write that the Markdown view cannot draw, turned into plain characters: maths written in LaTeX, and task list boxes.
 * Code is never touched. Pure.
 */

const WORDS: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', lambda: 'λ', mu: 'μ', nu: 'ν',
  xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  times: '×', cdot: '·', div: '÷', pm: '±', mp: '∓', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈', equiv: '≡', propto: '∝',
  infty: '∞', partial: '∂', nabla: '∇', sum: 'Σ', prod: 'Π', int: '∫', to: '→', rightarrow: '→', Rightarrow: '⇒', leftarrow: '←', leftrightarrow: '↔',
  in: '∈', notin: '∉', subset: '⊂', subseteq: '⊆', cup: '∪', cap: '∩', forall: '∀', exists: '∃', degree: '°', circ: '°', ldots: '…', cdots: '⋯', dots: '…',
  quad: ' ', qquad: '  ', left: '', right: '', displaystyle: '', limits: '',
};
const UP: Record<string, string> = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '+': '⁺', '-': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', n: 'ⁿ', i: 'ⁱ' };
const DOWN: Record<string, string> = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉', '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎', i: 'ᵢ', j: 'ⱼ', n: 'ₙ', x: 'ₓ' };

const GROUP = String.raw`\{((?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*)\}`;
/** Parentheses only where leaving them out would change the meaning. */
const group = (s: string) => (/^-?[\p{L}\p{N}.]+$/u.test(s) ? s : `(${s})`);

const script = (body: string, table: Record<string, string>, mark: string) => {
  const chars = [...body];
  return chars.every((c) => table[c]) ? chars.map((c) => table[c]).join('') : `${mark}(${body})`;
};

function plainMaths(tex: string): string {
  let s = tex;
  // Inner groups first, so a fraction inside a root keeps its shape.
  for (let i = 0; i < 4; i++) {
    const before = s;
    s = s
      .replace(new RegExp(String.raw`\\(?:text|textbf|mathrm|mathbf|mathit|operatorname|mbox|overline|boxed)\s*${GROUP}`, 'g'), '$1')
      .replace(new RegExp(String.raw`\\[dt]?frac\s*${GROUP}\s*${GROUP}`, 'g'), (_a, top, bottom) => `${group(plainMaths(top))}/${group(plainMaths(bottom))}`)
      .replace(new RegExp(String.raw`\\sqrt\s*\[(\w+)\]\s*${GROUP}`, 'g'), (_a, n, body) => `${script(n, UP, '^')}√${group(plainMaths(body))}`)
      .replace(new RegExp(String.raw`\\sqrt\s*${GROUP}`, 'g'), (_a, body) => `√${group(plainMaths(body))}`);
    if (s === before) break;
  }
  return s
    .replace(/\\begin\{[^}]*\}|\\end\{[^}]*\}/g, '')
    .replace(/\\\\/g, '\n')
    .replace(/\\([A-Za-z]+)/g, (_a, name) => WORDS[name] ?? name)
    .replace(/\\[,;:! ]/g, ' ')
    .replace(/\\([%$#&_{}])/g, '$1')
    .replace(new RegExp(String.raw`\^\s*(?:${GROUP}|(°)|([\p{L}\p{N}+-]))`, 'gu'), (_a, long, ...[deg, one]) => deg ?? script(long ?? one, UP, '^'))
    .replace(new RegExp(String.raw`_\s*(?:${GROUP}|([\p{L}\p{N}]))`, 'gu'), (_a, long, one) => script(long ?? one, DOWN, '_'))
    .replace(/&/g, ' ')
    .replace(/[{}]/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/** A pair of dollar signs is maths only when what is between them looks like it, so two prices are left alone. */
const isMaths = (body: string) => /\\[A-Za-z]|[\^_]\s*[{\d\p{L}]|^[\p{L}]$|^[\p{L}\d\s]*[=<>][\p{L}\d\s+*/().-]*$/u.test(body);

/** Models also use \[ \] and \( \) for ordinary brackets, such as a footnote mark; those are left for the Markdown view. */
const bracketed = (body: string) => isMaths(body.trim()) || /[=+<>]/.test(body);

const tidyProse = (text: string) => text
  .replace(/\$\$([\s\S]+?)\$\$/g, (_a, body) => `\n\n${plainMaths(body)}\n\n`)
  .replace(/\\\[([\s\S]+?)\\\]/g, (all, body) => (bracketed(body) ? `\n\n${plainMaths(body)}\n\n` : all))
  .replace(/\\\(([\s\S]+?)\\\)/g, (all, body) => (bracketed(body) ? plainMaths(body) : all))
  .replace(/(?<![\\$\w])\$(?!\s)([^$\n]+?)(?<!\s)\$(?![\w$])/g, (all, body) => (isMaths(body) ? plainMaths(body) : all))
  // A task list: the box is drawn, not left as brackets.
  .replace(/^(\s*(?:[-*+]|\d+\.)\s+)\[([ xX])\](?=\s)/gm, (_a, lead, mark) => `${lead}${mark === ' ' ? '☐' : '☑\uFE0E'}`);

/** Code fences and inline code, kept exactly as written. */
const CODE = /(^[ \t]*(`{3,}|~{3,})[\s\S]*?(?:^[ \t]*\2[ \t]*$|(?![\s\S]))|`[^`\n]+`)/gm;

export function readableText(text: string): string {
  if (!/[\\$[]/.test(text)) return text;
  const parts: string[] = [];
  let at = 0;
  for (const found of text.matchAll(CODE)) {
    parts.push(tidyProse(text.slice(at, found.index)), found[0]);
    at = found.index! + found[0].length;
  }
  parts.push(tidyProse(text.slice(at)));
  return parts.join('');
}

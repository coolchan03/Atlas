/**
 * Style check for a draft: finds the habits that make writing read as machine-made (dashes used as commas, curly quotes,
 * filler openers, chatbot phrases, exclamation marks) and fixes the purely mechanical ones. Pure. It is a style cleaner,
 * not a way to beat AI detectors: it says what it found and the person decides.
 */
export interface StyleHit { rule: string; text: string; line: number }
export interface StyleReport { hits: StyleHit[]; words: number; per100: number; verdict: 'clean' | 'some habits' | 'many habits' }

const RULES: { rule: string; re: RegExp }[] = [
  { rule: 'em dash', re: /—/g },
  { rule: 'curly quote', re: /[“”‘’]/g },
  { rule: 'exclamation mark', re: /!/g },
  { rule: 'chatbot phrase', re: /\b(as an ai|i hope this helps|certainly[,!]|great question|let me know if you|feel free to|i'd be happy to|here is a|here's a)\b/gi },
  { rule: 'filler phrase', re: /\b(it is worth noting|it's worth noting|it is important to note|in today's (fast-paced )?world|in conclusion|at the end of the day|when it comes to|plays a (crucial|vital|pivotal) role)\b/gi },
  { rule: 'stock word', re: /\b(delve|tapestry|testament|underscore[sd]?|foster(?:s|ed|ing)?|cultivate[sd]?|showcase[sd]?|seamless(?:ly)?|robust|comprehensive|leverage[sd]?|empower(?:s|ed|ing)?|revolutionary|pivotal|crucial)\b/gi },
  { rule: 'stock phrase', re: /\b(serves as|stands as|represents a|marks a turning point)\b/gi },
  { rule: 'not just X but Y', re: /\bnot just [^.;\n]{1,60}?,? but (also )?/gi },
];

export function wordCount(text: string): number { return (text.match(/\S+/g) ?? []).length; }

/** Every habit found, with the line it is on. */
export function checkStyle(text: string): StyleReport {
  const hits: StyleHit[] = [];
  text.split('\n').forEach((line, i) => {
    for (const { rule, re } of RULES) {
      for (const m of line.matchAll(new RegExp(re.source, re.flags))) hits.push({ rule, text: m[0].trim() || m[0], line: i + 1 });
    }
  });
  const words = wordCount(text);
  const per100 = words ? Math.round((hits.length / words) * 1000) / 10 : 0;
  const verdict = per100 === 0 ? 'clean' : per100 < 2 ? 'some habits' : 'many habits';
  return { hits, words, per100, verdict };
}

/** The mechanical fixes only: straight quotes, no em dashes, no exclamation marks. Wording is never changed. */
export function cleanMechanical(text: string): string {
  return text
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\s*—\s*/g, ' - ')
    .replace(/!+/g, '.');
}

/** The report as plain text for the model or the person: counts by rule, then each hit with its line. */
export function styleReportText(text: string): string {
  const r = checkStyle(text);
  if (!r.hits.length) return `No habits found in ${r.words} words.`;
  const counts = new Map<string, number>();
  r.hits.forEach((h) => counts.set(h.rule, (counts.get(h.rule) ?? 0) + 1));
  const summary = [...counts.entries()].map(([k, n]) => `${k}: ${n}`).join(', ');
  const list = r.hits.slice(0, 20).map((h) => `line ${h.line}: ${h.rule} "${h.text}"`).join('\n');
  return `${r.verdict}: ${r.hits.length} found in ${r.words} words (${r.per100} per 100 words). ${summary}.\n${list}${r.hits.length > 20 ? `\n... and ${r.hits.length - 20} more` : ''}`;
}

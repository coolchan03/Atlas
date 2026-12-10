/** Style rules for a project: banned words and phrases, flagged with their line and column. */

export interface StyleRules { name: string; banned: string[] }
export interface StyleFinding { term: string; line: number; column: number; text: string }

/** The shared Off Grid copy ban list (CLAUDE.md, Copy & Content Standards). */
export const BRAND_RULES: StyleRules = {
  name: 'Off Grid brand voice',
  banned: ['revolutionary', 'seamlessly', 'empower', 'leverage', 'robust', 'comprehensive', 'crucial', 'pivotal', 'delve', 'tapestry', 'testament', 'underscore', 'foster', 'cultivate', 'showcase', 'enhance', 'serves as', 'stands as', 'represents a', 'marks a turning point', 'it is worth noting'],
};

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Every banned term in the text, in reading order, with where it is. Pure. */
export function lintStyle(text: string, rules: StyleRules): StyleFinding[] {
  const findings: StyleFinding[] = [];
  text.split('\n').forEach((line, index) => {
    for (const term of rules.banned) {
      const re = new RegExp(`(?<![\\p{L}\\p{N}])${escape(term)}(?![\\p{L}\\p{N}])`, 'giu');
      let match: RegExpExecArray | null;
      while ((match = re.exec(line)) !== null) {
        findings.push({ term, line: index + 1, column: match.index + 1, text: line.trim() });
      }
    }
  });
  return findings.sort((x, y) => x.line - y.line || x.column - y.column);
}

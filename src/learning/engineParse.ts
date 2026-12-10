/** Reads the model's replies: numbered rulings, tagged lines and the question list. */

export const numbered = (items: { q: string }[]) => items.map((b, i) => `${i + 1}. ${b.q}`).join('\n');
/** Parses lines like "3: APPROVE" / "3 - REJECT: off topic" / "Q3 REJECT (vague)". */
export function rulings(text: string, n: number): Map<number, { ok: boolean; reason: string }> {
  const out = new Map<number, { ok: boolean; reason: string }>();
  for (const line of text.split('\n')) {
    const plain = line.replace(/\*\*/g, '');
    const V = '(APPROVE[D]?|ACCEPT(?:ED)?|PASS(?:ED)?|OK|REJECT(?:ED)?|FAIL(?:ED)?)';
    const V2 = '(APPROVE[D]?|ACCEPT(?:ED)?|PASS(?:ED)?|REJECT(?:ED)?|FAIL(?:ED)?)'; // later on the line: no bare "ok" (questions use it)
    // Prefer a verdict right after the number; otherwise the first verdict word later on the line.
    const m = plain.match(new RegExp(`^\\s*(?:[-*•]\\s*)?(?:Q(?:uestion)?|R(?:eport)?|#)?\\s*(\\d{1,2})\\s*[:.)\\-–—]?\\s*(?:[-–—:]\\s*)?${V}\\b\\s*[:\\-–—(]*\\s*(.*)$`, 'i'))
      || plain.match(new RegExp(`^\\s*(?:[-*•]\\s*)?(?:Q(?:uestion)?|R(?:eport)?|#)?\\s*(\\d{1,2})\\b[^\\n]*?[\\s:–—-]${V2}\\b\\s*[:\\-–—(]*\\s*(.*)$`, 'i'));
    if (!m) continue;
    const i = Number(m[1]);
    if (i < 1 || i > n) continue;
    out.set(i, { ok: /^(APPROVE|ACCEPT|PASS|OK)/i.test(m[2]), reason: m[3].replace(/\)\s*$/, '').trim() });
  }
  return out;
}
/**
 * Lines like "LESSON: ...", "Lessons 2 - ...", "Q3: ..." -> their text. A bare "LESSONS:" header
 * followed by a bullet/numbered list also counts (small models often answer that way).
 */
export function tagged(text: string, tag: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`^${tag.replace(/ /g, '\\s*')}(?:S|ES)?\\s*\\d*\\s*[:\\-–.)]\\s*(.*)$`, 'i');
  const anyTag = /^[A-Z][A-Z ]{1,15}\s*\d*\s*[:\-–]/;
  let inList = false;
  for (const raw of text.replace(/\*\*/g, '').split('\n')) {
    const l = raw.trim().replace(/^[-*•]\s+/, '');
    const m = l.replace(/^\d+[.)]\s+/, '').match(re) || l.match(re);
    if (m) { if (m[1].trim()) out.push(m[1].trim()); inList = !m[1].trim(); continue; }
    if (inList) {
      if (!l || anyTag.test(l)) { inList = false; continue; }
      const item = l.replace(/^\d+[.)]\s*/, '').trim();
      if (item) out.push(item);
    }
  }
  return out.filter((x) => x.length > 3);
}

/** Checks a resume for missing sections and bullets that claim work without a number. Pure, returns plain messages. */
const REQUIRED_SECTIONS = ['Experience', 'Education', 'Skills'] as const;
const BULLET = /^\s*(?:[-*•▪◦]|\d+[.)])\s+(.+)$/;

export function reviewResume(text: string): string[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const findings: string[] = [];

  for (const section of REQUIRED_SECTIONS) {
    const heading = new RegExp(`^${section}(\\s+history|\\s+work)?:?$`, 'i');
    if (!lines.some((l) => heading.test(l))) findings.push(`Missing section: ${section}`);
  }

  for (const line of lines) {
    const bullet = BULLET.exec(line);
    if (bullet && !/\d/.test(bullet[1])) findings.push(`Vague bullet, add a number: "${bullet[1].slice(0, 80)}"`);
  }
  return findings;
}

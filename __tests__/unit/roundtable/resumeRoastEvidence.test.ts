import { advance, newSession, notesLimitFor, turnPrompt, type Ask } from '../../../src/roundtable/engine';
import { formatById } from '../../../src/roundtable/formats';
import {
  RESUME_ROAST_NOTES_LIMIT, RESUME_ROAST_RULES, buildResumeRoastNotes, emptyResumeRoastIntake,
  excerptWithCoverage, fitResumeRoastNotes, readResumeRoastSection,
} from '../../../src/roundtable/resumeRoast';

const NOW = new Date('2026-12-25T12:00:00Z').getTime();

const filler = (label: string, count: number): string =>
  Array.from({ length: count }, (_, i) => `- ${label} ${i + 1}: routine reporting and reconciliation checks for the regional team`).join('\n');

const LONG_RESUME = [
  'Ada Lovelace',
  'Data Analyst',
  'ada@example.com | +1 555 0100',
  '',
  'Experience',
  '- Wrote 3 analyses that cut reporting time by 25%',
  '- Led 4 analysts on data quality checks',
  filler('Earlier role task', 120),
  '',
  'Skills',
  'Python, SQL, data analysis, reporting, dashboards, weekly reports, audit controls',
  '',
  '- UNIQUE_LAST_PAGE_ACHIEVEMENT: closed the year-end ledger 37% faster with zero audit exceptions',
].join('\n');

const LONG_POSTING = [
  'Senior Data Analyst at Lakeside Health',
  'Python, SQL, data analysis, reporting and dashboards for weekly reports.',
  filler('Posting duty', 105),
  'CONFLICTING_REQUIREMENT: must hold an active CPA licence and have 9 years of public audit sign-off authority.',
].join('\n');

const LONG_COVER = [
  'Dear hiring team, I am Ada and I would like to help with your weekly reports.',
  filler('Cover paragraph sentence', 45),
  'COVER_LETTER_MARKER: available to start on 15 January.',
].join('\n');

const LONG_PROFILE = ['Private career profile: my current employer is Acme Secret Co.', filler('Profile detail', 30), 'PROFILE_LAST_LINE: prefer remote roles.'].join('\n');

const intake = () => ({
  ...emptyResumeRoastIntake(),
  resumeId: 'r1',
  posting: LONG_POSTING,
  employerUrl: 'https://lakeside.example/jobs/123',
  roleLevel: 'Senior',
  location: 'Remote in the US',
  industry: 'Healthcare',
  pay: 'At least 90,000',
  useProfile: true,
});

const coverageOf = (text: string): string => readResumeRoastSection(text, 'coverage');

const buildNotes = () => buildResumeRoastNotes({
  baseNotes: '',
  intake: intake(),
  resume: { name: 'Ada.pdf', kind: 'resume' as const, text: LONG_RESUME },
  coverLetter: LONG_COVER,
  profile: LONG_PROFILE,
  now: NOW,
});

it('the long fixture really exceeds every source budget and the old prompt limit', () => {
  expect(LONG_RESUME.length).toBeGreaterThan(10_000);
  expect(LONG_POSTING.length).toBeGreaterThan(7_500);
  expect(LONG_COVER.length).toBeGreaterThan(3_500);
  expect(LONG_PROFILE.length).toBeGreaterThan(1_500);
});

it('keeps the reserved rules, the last-page achievement, the conflict, the cover marker and coverage in the prompt', () => {
  const format = formatById('resume-roast')!;
  const role = format.roles('').find((r) => r.id === 'skim')!;
  const step = format.plan(1)[0];
  const notes = buildNotes();
  const { system, user } = turnPrompt({ role, step, format, topic: 'Senior Data Analyst at Lakeside Health', notes });

  expect(system).toContain('resume critique');
  expect(user).toContain(RESUME_ROAST_RULES);
  expect(user).toContain('never say the requirement is met');
  expect(user).toContain('UNIQUE_LAST_PAGE_ACHIEVEMENT');
  expect(user).toContain('CONFLICTING_REQUIREMENT');
  expect(user).toContain('COVER_LETTER_MARKER');
  expect(user).toContain('PROFILE_LAST_LINE');
  expect(user).toContain('[[ROAST_SECTION:coverage]]');

  // The two facts stay in separate, labelled sections so the panel can tell them apart.
  const posting = readResumeRoastSection(user, 'posting');
  const resume = readResumeRoastSection(user, 'resume');
  const cover = readResumeRoastSection(user, 'cover_letter');
  expect(posting).toContain('TARGET POSTING:');
  expect(posting).toContain('CONFLICTING_REQUIREMENT');
  expect(posting).not.toContain('UNIQUE_LAST_PAGE_ACHIEVEMENT');
  expect(resume).toContain('SELECTED RESUME: Ada.pdf');
  expect(resume).toContain('UNIQUE_LAST_PAGE_ACHIEVEMENT');
  expect(resume).not.toContain('CONFLICTING_REQUIREMENT');
  expect(cover).toContain('COVER_LETTER_MARKER');

  // The rules are in their own section, not buried after the sources.
  expect(readResumeRoastSection(user, 'rules')).toBe(`ROAST RULES: ${RESUME_ROAST_RULES}`);
  expect(user.indexOf('ROAST RULES:')).toBeLessThan(user.indexOf('TARGET POSTING:'));
  expect(coverageOf(user)).toMatch(/included characters/);
  expect(coverageOf(user)).toMatch(/omitted characters/);

  // The prompt stays inside its budget and records what was shortened.
  expect(notes.length).toBeGreaterThan(RESUME_ROAST_NOTES_LIMIT);
  expect(readResumeRoastSection(notes, 'posting')).toContain(LONG_POSTING);
  expect(readResumeRoastSection(notes, 'resume')).toContain(LONG_RESUME);
  expect(readResumeRoastSection(notes, 'cover_letter')).toContain(LONG_COVER);
  expect(readResumeRoastSection(notes, 'profile')).toContain(LONG_PROFILE);
  const marker = 'Notes (facts may come from these):\n';
  const notesStart = user.indexOf(marker) + marker.length;
  const yourTurn = user.indexOf('\n\nYour turn,');
  expect(yourTurn).toBeGreaterThan(notesStart);
  expect(yourTurn - notesStart).toBeLessThanOrEqual(notesLimitFor('resume-roast'));
  expect(user).toContain('PROMPT FIT');
  const coverage = readResumeRoastSection(user, 'coverage');
  expect(coverage).toContain('section ID: posting');
  expect(coverage).toContain('section ID: resume');
  expect(coverage).toContain('section ID: cover_letter');
  expect(coverage).toContain('rules: included in full');
  expect(coverage).toMatch(/omitted characters/);
});

it('a panel run receives both facts and can distinguish the achievement from the conflict', async () => {
  const format = formatById('resume-roast')!;
  const prompts: string[] = [];
  const ask: Ask = async (_system, user) => {
    prompts.push(user);
    return 'The resume shows UNIQUE_LAST_PAGE_ACHIEVEMENT. The posting requires a CPA licence that the resume does not show.';
  };
  const session = await advance(newSession(format, { topic: 'Senior Data Analyst at Lakeside Health', notes: buildNotes(), rounds: 1 }), { ask });
  const evidencePrompts = prompts.filter((prompt) => prompt.includes('RESUME ROAST INTAKE'));
  expect(evidencePrompts.length).toBeGreaterThan(0);
  for (const prompt of evidencePrompts) {
    expect(prompt).toContain('UNIQUE_LAST_PAGE_ACHIEVEMENT');
    expect(prompt).toContain('CONFLICTING_REQUIREMENT');
    expect(prompt).toContain(RESUME_ROAST_RULES);
  }
  const visible = session.turns.filter((turn) => !turn.hidden);
  expect(visible.length).toBeGreaterThan(0);
  expect(visible[0].text).toContain('UNIQUE_LAST_PAGE_ACHIEVEMENT');
  expect(visible[0].text).toContain('CPA licence');
});

it('keeps the reserved rules and the key evidence when the notes start with very long base notes', () => {
  const baseNotes = `Pay band note.\n${'Focus note about the role and the evidence. '.repeat(1800)}END_OF_BASE_NOTES`;
  const notes = buildResumeRoastNotes({
    baseNotes,
    intake: intake(),
    resume: { name: 'Ada.pdf', kind: 'resume', text: LONG_RESUME },
    coverLetter: LONG_COVER,
    profile: LONG_PROFILE,
    now: NOW,
  });
  expect(notes.length).toBeGreaterThan(RESUME_ROAST_NOTES_LIMIT);
  const fitted = fitResumeRoastNotes(notes, RESUME_ROAST_NOTES_LIMIT);
  expect(fitted.length).toBeLessThanOrEqual(RESUME_ROAST_NOTES_LIMIT);
  expect(fitted).toContain(RESUME_ROAST_RULES);
  expect(fitted).toContain('UNIQUE_LAST_PAGE_ACHIEVEMENT');
  expect(fitted).toContain('CONFLICTING_REQUIREMENT');
  expect(fitted).toContain('END_OF_BASE_NOTES');
  expect(readResumeRoastSection(fitted, 'coverage')).toContain('PROMPT FIT');
});

it('never cuts the reserved rules or the coverage record when the prompt limit is tight', () => {
  const notes = buildNotes();
  for (const limit of [RESUME_ROAST_NOTES_LIMIT, 4000, 2000]) {
    const fitted = fitResumeRoastNotes(notes, limit);
    expect(fitted.length).toBeLessThanOrEqual(limit);
    expect(readResumeRoastSection(fitted, 'rules')).toBe(`ROAST RULES: ${RESUME_ROAST_RULES}`);
    const coverage = readResumeRoastSection(fitted, 'coverage');
    expect(coverage).toContain('COVERAGE RECORD');
    expect(coverage).toContain('omitted characters');
    expect(coverage).toContain('section ID: resume');
  }
  // Even below the rules length the rules section stays complete rather than being sliced.
  const tiny = fitResumeRoastNotes(notes, 200);
  expect(readResumeRoastSection(tiny, 'rules')).toBe(`ROAST RULES: ${RESUME_ROAST_RULES}`);
});

it('cuts the middle of a long source and records exact included and omitted ranges', () => {
  const source = `${'A'.repeat(1800)}\nMIDDLE_MARKER\n${'B'.repeat(1800)}\nTAIL_MARKER`;
  const excerpt = excerptWithCoverage(source, 1200, 'resume');
  expect(excerpt.text.length).toBeLessThanOrEqual(1200);
  expect(excerpt.text).toContain('AAAA');
  expect(excerpt.text).toContain('TAIL_MARKER');
  expect(excerpt.text).toContain('characters omitted from the middle of section resume');
  expect(excerpt.omittedRanges.length).toBe(1);
  expect(excerpt.includedRanges.length).toBe(2);
  const [omitted] = excerpt.omittedRanges;
  expect(source.slice(omitted.start - 1, omitted.end)).toContain('MIDDLE_MARKER');
  for (const range of excerpt.includedRanges) {
    expect(range.start).toBeGreaterThanOrEqual(1);
    expect(range.end).toBeLessThanOrEqual(source.length);
  }
  expect(excerpt.includedRanges[0]).toEqual({ start: 1, end: excerpt.includedRanges[0].end });
  expect(excerpt.includedRanges[1].end).toBe(source.length);
});

it('returns a short source unchanged with a full-coverage record', () => {
  const excerpt = excerptWithCoverage('short resume text', 8000, 'resume');
  expect(excerpt).toEqual({ text: 'short resume text', includedRanges: [{ start: 1, end: 17 }], omittedRanges: [] });
});

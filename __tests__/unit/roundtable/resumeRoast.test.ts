import {
  analyzeAtsResume, buildResumeRoastContext, buildResumeRoastNotes, emptyResumeRoastIntake, resumeEvidence,
  topicFromPosting, validEvidenceDate, validateLaborMarketEvidence, validateResumeRoastIntake, type LaborMarketEvidence,
} from '../../../src/roundtable/resumeRoast';

const NOW = new Date('2026-12-25T12:00:00Z').getTime();
const RESUME = `Ada Lovelace
Data Analyst
ada@example.com | +1 555 0100

Experience
- Wrote 3 analyses that cut reporting time by 25%
- Led 4 analysts on data quality checks
- Built dashboards for Lakeside Health that saved 6 hours each week

Education
BSc Mathematics

Skills
Python, SQL, data analysis, reporting, dashboards, weekly reports`;
const POSTING = 'Data Analyst at Lakeside Health\nPython, SQL, data analysis, reporting and dashboards for weekly reports.';

const validEvidence: LaborMarketEvidence = {
  source: 'Bureau of Labor Statistics', url: 'https://www.bls.gov/ooh/', date: '2026-12-01', credibility: 'official', note: 'Occupational outlook',
};
const baseIntake = () => ({
  ...emptyResumeRoastIntake(), resumeId: 'r1', posting: POSTING, employerUrl: 'https://lakeside.example/jobs/123',
  roleLevel: 'Mid level', location: 'Remote in the US', industry: 'Healthcare', pay: 'At least 62,000', laborMarket: [validEvidence],
});

describe('ATS resume checklist', () => {
  it('passes a clean resume with headings, contact details, numbers and posting terms', () => {
    const ats = analyzeAtsResume(RESUME, POSTING);
    expect(ats.total).toBe(6);
    expect(ats.passed).toBe(6);
    expect(ats.missingKeywords).toEqual([]);
  });

  it('flags tables, missing sections, no numbers and missing posting terms', () => {
    const weak = 'Ada\tData\nNo contact here\nShe worked on reports';
    const ats = analyzeAtsResume(weak, POSTING);
    const byId = Object.fromEntries(ats.checks.map((c) => [c.id, c]));
    expect(byId.contact.ok).toBe(false);
    expect(byId.headings.ok).toBe(false);
    expect(byId.layout.ok).toBe(false);
    expect(byId.bullets.ok).toBe(false);
    expect(byId.numbers.ok).toBe(false);
    expect(byId.keywords.ok).toBe(false);
    expect(byId.keywords.detail).toMatch(/Posting terms not found/);
  });
});

describe('evidence-based strengths and gaps', () => {
  it('quotes only real resume lines and posting words, and never invents a credential', () => {
    const ats = analyzeAtsResume(RESUME, POSTING);
    const evidence = resumeEvidence(RESUME, POSTING, ats);
    expect(evidence.strengths.join('\n')).toContain('Wrote 3 analyses that cut reporting time by 25%');
    expect(evidence.strengths.join('\n')).toContain('Posting terms already in the resume');
    expect(evidence.gaps).toEqual([]);
    const noCredentials = `${evidence.strengths.join(' ')} ${evidence.gaps.join(' ')}`;
    expect(noCredentials).not.toMatch(/degree|certif|licensed|credential/i);
  });

  it('lists missing posting terms and unquantified bullets as gaps without guessing', () => {
    const weak = 'Ada\nada@example.com\n\nExperience\n- Helped the team\n- Wrote reports';
    const ats = analyzeAtsResume(weak, POSTING);
    const evidence = resumeEvidence(weak, POSTING, ats);
    expect(evidence.gaps.join('\n')).toMatch(/Posting terms not found/);
    expect(evidence.gaps.join('\n')).toMatch(/bullets have no number/);
    expect(evidence.gaps.join('\n')).not.toMatch(/certified|degree/i);
  });
});

describe('dated labor-market evidence and intake validation', () => {
  it('accepts real past dates, including a leap day, and rejects impossible or future dates', () => {
    expect(validEvidenceDate('2024-02-29', NOW)).toBe(true);
    expect(validEvidenceDate('2026-02-29', NOW)).toBe(false);
    expect(validEvidenceDate('2026-13-01', NOW)).toBe(false);
    expect(validEvidenceDate('2026-12-25', NOW)).toBe(true);
    expect(validEvidenceDate('2026-12-26', NOW)).toBe(false);
    expect(validEvidenceDate('yesterday', NOW)).toBe(false);
  });

  it('checks a labor-market entry for source, real date, link and credibility', () => {
    expect(validateLaborMarketEvidence(validEvidence, NOW)).toEqual([]);
    expect(validateLaborMarketEvidence({ ...validEvidence, source: ' ', date: '2026-12-31', url: 'not a url' }, NOW)).toEqual([
      'Add the labor-market source name.', 'Use a real date in YYYY-MM-DD form that is not in the future.', 'The labor-market source link must start with http:// or https://.',
    ]);
  });

  it('requires a chosen resume, a posting, a valid employer link and valid evidence before start', () => {
    const valid = validateResumeRoastIntake(baseIntake(), { resumeSelected: true, now: NOW });
    expect(valid).toEqual([]);
    const bad = validateResumeRoastIntake({ ...baseIntake(), posting: 'short', employerUrl: 'ftp://bad', laborMarket: [{ ...validEvidence, date: '2026-12-31' }] }, { resumeSelected: false, now: NOW });
    expect(bad).toEqual([
      'Choose a resume or CV from Resume tools.', 'Paste the target job posting so the panel can check the match.',
      'The employer link must start with http:// or https://.', 'Use a real date in YYYY-MM-DD form that is not in the future.',
    ]);
  });
});

describe('Resume roast context builder', () => {
  it('builds a local context with posting, constraints, ATS, evidence and dated sources', () => {
    const context = buildResumeRoastContext({ intake: baseIntake(), resume: { name: 'Ada.pdf', kind: 'resume', text: RESUME }, coverLetter: 'Dear hiring team, I am Ada.', now: NOW });
    expect(context).toContain('RESUME ROAST INTAKE');
    expect(context).toContain('Target: Data Analyst at Lakeside Health');
    expect(context).toContain('Employer link: https://lakeside.example/jobs/123');
    expect(context).toContain('Role level: Mid level');
    expect(context).toContain('Location constraint: Remote in the US');
    expect(context).toContain('Industry: Healthcare');
    expect(context).toContain('Pay constraint: At least 62,000');
    expect(context).toContain('COVER LETTER:\nDear hiring team, I am Ada.');
    expect(context).toContain('ATS CHECK');
    expect(context).toContain('Wrote 3 analyses that cut reporting time by 25%');
    expect(context).toContain('Bureau of Labor Statistics | date 2026-12-01 | Official data');
    expect(context).toContain('Never invent an employer, date, degree, certification, number, skill or credential');
    expect(context).toContain('never claim holiday hiring is zero');
  });

  it('includes the profile only when the person switched it on', () => {
    const secret = 'Private career profile: my current employer is Acme Secret Co.';
    const off = buildResumeRoastContext({ intake: { ...baseIntake(), useProfile: false }, resume: { name: 'Ada.pdf', kind: 'resume', text: RESUME }, profile: secret, now: NOW });
    expect(off).toContain('Career profile: not shared; do not use About me or memories');
    expect(off).not.toContain('Acme Secret Co.');
    const on = buildResumeRoastContext({ intake: { ...baseIntake(), useProfile: true }, resume: { name: 'Ada.pdf', kind: 'resume', text: RESUME }, profile: secret, now: NOW });
    expect(on).toContain('Acme Secret Co.');
  });

  it('does not let invalid dated evidence be cited', () => {
    const future = { ...validEvidence, source: 'Future source', date: '2027-01-01' };
    const context = buildResumeRoastContext({ intake: { ...baseIntake(), laborMarket: [future] }, resume: { name: 'Ada.pdf', kind: 'resume', text: RESUME }, now: NOW });
    expect(context).not.toContain('Future source');
    expect(context).toContain('Labor market: unknown. No verified dated source was provided.');
    expect(context).toContain('recruiter response rates');
    expect(context).not.toMatch(/recruiter response probability is \d/i);
  });

  it('keeps existing notes before the intake and derives a topic from the posting', () => {
    const notes = buildResumeRoastNotes({ baseNotes: 'Please focus on the pay band.', intake: baseIntake(), resume: { name: 'Ada.pdf', kind: 'resume', text: RESUME }, now: NOW });
    expect(notes.indexOf('Please focus on the pay band.')).toBeLessThan(notes.indexOf('RESUME ROAST INTAKE'));
    expect(topicFromPosting(POSTING)).toBe('Data Analyst at Lakeside Health');
  });
});

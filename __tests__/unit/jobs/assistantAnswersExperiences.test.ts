import {
  OPENING_QUESTION, applyExperienceAnswer, extractKnownFacts, inferPersonalResponsibility, nextExperienceQuestion,
  redactSensitive, validateExperience, type ExperienceEntry, type ExperienceQuestion,
} from '../../../src/jobs/assistant/experiences';

const NOW = Date.UTC(2026, 11, 28);
const QUESTION: ExperienceQuestion = {
  id: 'exp:mistake:general', category: 'mistake', competency: 'accuracy_correction_review',
  text: 'Tell me about a real mistake or something you missed at work.', missing: 'ownership', reason: 'test',
};
const LABELLED = [
  'Situation: During month-end close at Acme Corp I missed two invoices.',
  'Responsibility: I was responsible for the posting batch.',
  'Actions: I missed the cutoff on two invoices; I corrected the postings and added a second review.',
  'Result: All four invoices were posted correctly and nothing was late the next month.',
  'Lesson: I now check the batch against the register and log each step.',
  'Numbers: 4 invoices; 1 day',
  'Competencies: accuracy_correction_review',
].join('\n');

const baseEntry = (over: Partial<ExperienceEntry> = {}): ExperienceEntry => ({
  id: 'exp-1', category: 'mistake', situation: 'I missed two invoices during close.', responsibility: 'I owned the posting batch.',
  personalActions: ['I missed the cutoff on two invoices.', 'I corrected the postings and added a second review.'],
  teamOutcomes: '', result: 'All invoices were posted correctly.', lesson: 'I now check the batch against the register.',
  confirmedNumbers: ['4 invoices'], competencies: ['accuracy_correction_review'], source: 'user', createdAt: NOW,
  lastConfirmedAt: NOW, restrictions: [], privateByDefault: false, personalResponsibility: true, ...over,
});

describe('experience library (Part 2 section 3)', () => {
  it('reads only facts that exist in the resume and approved profile', () => {
    const facts = extractKnownFacts('Senior Bookkeeper at nonprofit\nCPA\nCut close time by 25%', 'Approved profile text');
    const values = facts.map((fact) => fact.value);
    expect(values).toContain('Senior Bookkeeper at nonprofit');
    expect(values).toContain('CPA');
    expect(values).toContain('25%');
    expect(facts.some((fact) => fact.kind === 'role' && fact.source === 'resume')).toBe(true);
    expect(facts.find((fact) => fact.kind === 'profile')?.value).toBe('Approved profile text');
    expect(extractKnownFacts('', '')).toEqual([]);
  });

  it('asks one targeted question at a time and prefers the Jordan bookkeeping opener', () => {
    const knownFacts = extractKnownFacts('Senior Bookkeeper at nonprofit');
    const first = nextExperienceQuestion({ entries: [], knownFacts });
    expect(first?.text).toBe(OPENING_QUESTION);
    expect(first?.id).toBe('exp:mistake:bookkeeping');
    const skipped = nextExperienceQuestion({ entries: [], knownFacts, state: { skipped: ['exp:mistake:bookkeeping'] } });
    expect(skipped?.id).not.toBe('exp:mistake:bookkeeping');
    const changed = nextExperienceQuestion({ entries: [], knownFacts, state: { skipped: ['exp:mistake:bookkeeping'], factsChanged: true } });
    expect(changed?.id).toBe('exp:mistake:bookkeeping');
    expect(nextExperienceQuestion({ entries: [baseEntry()], knownFacts })?.category).toBe('financial_discrepancy');
  });

  it('supports Skip, Use once and Save without inventing missing fields', () => {
    const skip = applyExperienceAnswer({ question: QUESTION, answer: LABELLED, action: 'skip' }, []);
    expect(skip.skipped).toBe(true);
    expect(skip.entries).toEqual([]);
    expect(skip.persisted).toBe(false);
    expect(skip.skippedQuestionId).toBe(QUESTION.id);

    const once = applyExperienceAnswer({ question: QUESTION, answer: LABELLED, action: 'use_once', now: NOW }, []);
    expect(once.persisted).toBe(false);
    expect(once.entries).toEqual([]);
    expect(once.entry?.situation).toContain('missed two invoices');

    const saved = applyExperienceAnswer({ question: QUESTION, answer: LABELLED, action: 'save', now: NOW, clientNames: ['Acme Corp'] }, []);
    expect(saved.persisted).toBe(true);
    expect(saved.entries).toHaveLength(1);
    expect(saved.entry?.personalActions).toHaveLength(2);
    expect(saved.entry?.confirmedNumbers).toEqual(['4 invoices', '1 day']);
    expect(saved.missing).toEqual([]);
    expect(saved.followUp).toBeUndefined();

    const empty = applyExperienceAnswer({ question: QUESTION, answer: 'I fixed it.', action: 'save', now: NOW }, []);
    expect(empty.entry?.situation).toBe('I fixed it.');
    expect(empty.entry?.lesson).toBe('');
    expect(empty.missing.length).toBeGreaterThan(0);
    expect(empty.followUp).toBeTruthy();
    expect(empty.entry?.lesson).not.toMatch(/learn/i);
  });

  it('removes client names, e-mail addresses, SSNs and long account numbers', () => {
    const result = redactSensitive('Acme Corp paid jordan@example.com from account 1234-5678-9012 123-45-6789', { clientNames: ['Acme Corp'] });
    expect(result.text).not.toContain('Acme Corp');
    expect(result.text).not.toContain('jordan@example.com');
    expect(result.text).not.toContain('123-45-6789');
    expect(result.text).not.toContain('5678');
    expect(result.removed.length).toBeGreaterThan(0);
    const saved = applyExperienceAnswer({ question: QUESTION, answer: LABELLED, action: 'save', now: NOW, clientNames: ['Acme Corp'] }, []);
    expect(JSON.stringify(saved.entries)).not.toContain('Acme Corp');
    expect(saved.entry?.situation).toContain('[client]');
    expect(saved.redactions).toContain('Acme Corp');
  });

  it('never attributes another person\'s mistake to the candidate', () => {
    const blamed = LABELLED.replace('Actions: I missed the cutoff on two invoices; I corrected the postings and added a second review.', 'Actions: I noted that my colleague made the mistake on the invoice.');
    expect(inferPersonalResponsibility(blamed, 'mistake')).toBe(false);
    const saved = applyExperienceAnswer({ question: { ...QUESTION, missing: 'ownership' }, answer: blamed, action: 'save', now: NOW }, []);
    expect(saved.entry?.personalResponsibility).toBe(false);
    expect(saved.missing).toContain('ownership');
    expect(saved.followUp).toMatch(/personally miss|person's mistake|personally/i);
    expect(validateExperience(saved.entry as ExperienceEntry).join(' ')).toMatch(/personally/i);
    expect(nextExperienceQuestion({ entries: saved.entries, knownFacts: [] })?.category).toBe('mistake');
  });

  it('Correct updates the chosen saved story and keeps its id', () => {
    const original = baseEntry();
    const correction = LABELLED.replace('Result: All four invoices were posted correctly and nothing was late the next month.', 'Result: Every invoice was posted and the next close was clean.');
    const corrected = applyExperienceAnswer({ question: QUESTION, answer: '', action: 'correct', existing: original, correction, now: NOW + 10 }, [original]);
    expect(corrected.persisted).toBe(true);
    expect(corrected.entry?.id).toBe(original.id);
    expect(corrected.entry?.result).toBe('Every invoice was posted and the next close was clean.');
    expect(corrected.entry?.lastConfirmedAt).toBe(NOW + 10);
    expect(corrected.entries[0].result).toBe('Every invoice was posted and the next close was clean.');
    const missing = applyExperienceAnswer({ question: QUESTION, answer: LABELLED, action: 'correct' }, []);
    expect(missing.errors.length).toBeGreaterThan(0);
  });
});

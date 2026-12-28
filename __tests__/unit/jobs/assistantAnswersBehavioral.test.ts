import {
  BEHAVIORAL_GUIDANCE, buildBehavioralAnswer, fitFieldAnswer, inferCompetency, isFailureQuestion, type BehavioralAnswerInput,
} from '../../../src/jobs/assistant/behavioral';
import type { ExperienceEntry } from '../../../src/jobs/assistant/experiences';

const NOW = Date.UTC(2026, 11, 28);
const entry = (over: Partial<ExperienceEntry> = {}): ExperienceEntry => ({
  id: 'exp-1', category: 'mistake', situation: 'During the clinic close I missed two invoices.',
  responsibility: 'I owned the posting batch.',
  personalActions: [
    'I kept a dated log of every check and escalated the variance to my manager.',
    'I rebuilt the close calendar, told the team about each deadline and added a second review before release.',
  ],
  teamOutcomes: 'The team closed on time.', result: 'All four invoices were posted correctly, saving 2 days.',
  lesson: 'I now check the register before every close and log each approval.', confirmedNumbers: ['4 invoices', '2 days'],
  competencies: ['accuracy_correction_review'], source: 'user', createdAt: NOW, lastConfirmedAt: NOW,
  restrictions: [], privateByDefault: false, personalResponsibility: true, ...over,
});
const RESEARCH = {
  priorities: [{ priority: 'Documentation and internal controls', sources: [{ title: 'Careers', url: 'https://example.test/careers', date: '2026-12-20' }] }],
  facts: [{ claim: 'Northwind invests in rural clinics', kind: 'third_party' as const, url: 'https://example.test/news', date: '2026-12-19', passage: 'Rural clinic investment.' }],
  unknown: ['Local pay band'], verifiedIdentity: true,
};

describe('behavioral answers (Part 2 section 4)', () => {
  it('keeps the position, explore and demonstrate guidance table and infers competency from the job', () => {
    expect(BEHAVIORAL_GUIDANCE.map((item) => item.position)).toEqual(['Internal Auditor', 'Assistant Controller', 'Credit Analyst', 'Financial Analyst', 'Accounting Manager', 'Staff Accountant']);
    expect(inferCompetency({ title: 'Internal Auditor' }).guidance.competency).toBe('detect_escalate_prevent');
    expect(inferCompetency({ title: 'Assistant Controller' }).guidance.explore).toBe('A close or reporting delay');
    expect(inferCompetency({ title: 'Credit Analyst' }).guidance.demonstrates).toBe('Risk judgment and checking assumptions');
    expect(inferCompetency({ title: 'Financial Analyst' }).guidance.competency).toBe('forecast_testing');
    expect(inferCompetency({ title: 'Accounting Manager' }).guidance.competency).toBe('delegation_follow_through');
    expect(inferCompetency({ title: 'Staff Accountant' }).guidance.demonstrates).toBe('Accuracy, correction and review');
    expect(inferCompetency({ title: 'Finance Specialist', posting: 'Own the month-end close and financial reporting.' }).guidance.position).toBe('Assistant Controller');
    expect(isFailureQuestion('Tell me about a failure you experienced.')).toBe(true);
    expect(isFailureQuestion('Tell me about a time you led a project.')).toBe(false);
  });

  it('asks for a real example instead of inventing a failure or a number', () => {
    const result = buildBehavioralAnswer({
      job: { title: 'Staff Accountant', posting: 'Reconciliations and journal entries.' },
      question: 'Tell me about a failure you experienced.',
      experiences: [entry({ category: 'accomplishment', personalResponsibility: true })],
    });
    expect(result.status).toBe('needs_example');
    expect(result.answers).toBeUndefined();
    expect(result.questionForUser).toMatch(/real time you personally missed/);
    expect(result.questionForUser).toMatch(/what changed afterward/i);
    expect(result.questionForUser).not.toMatch(/\$|\d/);
    expect(result.reviewPane.supportingFacts).toEqual([]);
    expect(result.askBeforeSaving).toBe(true);
  });

  it('answers from confirmed facts, keeps citations in the review pane and asks before saving', () => {
    const input: BehavioralAnswerInput = {
      job: { title: 'Staff Accountant', posting: 'Reconciliations and journal entries.' },
      question: 'Tell me about a failure you experienced.',
      experiences: [entry()],
      employerResearch: RESEARCH,
    };
    const result = buildBehavioralAnswer(input);
    expect(result.status).toBe('answered');
    expect(result.competency).toBe('accuracy_correction_review');
    expect(result.selected.length).toBeGreaterThanOrEqual(1);
    expect(result.answers?.full).toMatch(/^During the clinic close/);
    expect(result.answers?.full).toContain('I rebuilt the close calendar');
    expect(result.answers?.full).toContain('saving 2 days');
    expect(result.answers?.full).not.toContain('https://example.test');
    expect(result.answers?.full).not.toContain('Northwind');
    expect(result.reviewPane.citations.map((item) => item.url)).toContain('https://example.test/careers');
    expect(result.reviewPane.citations.some((item) => item.url === 'https://example.test/news' && item.date === '2026-12-19')).toBe(true);
    expect(result.reviewPane.supportingFacts.length).toBeGreaterThan(2);
    expect(result.fitExplanation).toMatch(/Strongest fit/i);
    expect(result.askBeforeSaving).toBe(true);
    const withCitations = buildBehavioralAnswer({ ...input, includeCitationsInAnswer: true });
    expect(withCitations.answers?.full).toContain('Sources:');
    expect(withCitations.answers?.full).toContain('https://example.test/news');
  });

  it('changes employer emphasis while keeping identical underlying facts and no client identifiers', () => {
    const confidential = entry({ situation: 'During the audit at Acme Corp I missed two invoices.' });
    const shared = { job: { title: 'Staff Accountant', posting: 'Reconciliations and close.' }, question: 'Tell me about a failure you experienced.', experiences: [confidential], clientNames: ['Acme Corp'] };
    const documentation = buildBehavioralAnswer({ ...shared, employerFocus: 'documentation' });
    const deadlines = buildBehavioralAnswer({ ...shared, employerFocus: 'deadlines' });
    const fullDoc = documentation.answers?.full ?? '';
    const fullDead = deadlines.answers?.full ?? '';
    expect(fullDoc).not.toEqual(fullDead);
    expect(fullDoc.indexOf('dated log')).toBeLessThan(fullDoc.indexOf('close calendar'));
    expect(fullDead.indexOf('close calendar')).toBeLessThan(fullDead.indexOf('dated log'));
    const facts = [
      'I kept a dated log of every check and escalated the variance to my manager.',
      'I rebuilt the close calendar, told the team about each deadline and added a second review before release.',
      'All four invoices were posted correctly, saving 2 days.',
      'I now check the register before every close and log each approval.',
    ];
    for (const fact of facts) { expect(fullDoc).toContain(fact); expect(fullDead).toContain(fact); }
    for (const text of [fullDoc, fullDead, documentation.answers?.form ?? '', documentation.answers?.spoken ?? '', JSON.stringify(documentation.reviewPane)]) {
      expect(text).not.toContain('Acme');
    }
  });

  it('fits a 500-character form field without cutting the corrective action or the lesson', () => {
    const long = entry({
      situation: 'Near the end of a very busy quarter close, while the team was also covering two open roles and answering auditor requests, I missed two invoices in the posting batch and did not notice until the review the next morning after the first reports had already gone out to managers.',
      responsibility: 'I was responsible for the posting batch, the review checklist and the daily status note to the controller.',
      personalActions: [
        'I kept a dated log of every check and escalated the variance to my manager before the reports were final.',
        'I corrected the posting and added a second review before release.',
      ],
      result: 'All invoices were posted correctly and the next close was clean.',
      lesson: 'I now check the register before every close and log each approval.',
      confirmedNumbers: [],
    });
    const result = buildBehavioralAnswer({ job: { title: 'Staff Accountant' }, question: 'Tell me about a failure you experienced.', experiences: [long], fieldLimit: 500 });
    const form = result.answers?.form ?? '';
    expect(result.answers?.withinLimit).toBe(true);
    expect(form.length).toBeLessThanOrEqual(500);
    expect(form).toContain('I corrected the posting and added a second review before release.');
    expect(form).toContain('I now check the register before every close and log each approval.');
    expect(result.answers?.full.length).toBeGreaterThan(500);
    expect(fitFieldAnswer(`${'First sentence is long here. '.repeat(12)}Last lesson stays whole.`, 120).length).toBeLessThanOrEqual(120);
  });
});

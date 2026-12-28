import {
  buildInterviewPack, openInterviewPrep, refreshEmployerResearch, submittedAnswerText,
  type SubmittedApplicationSnapshot,
} from '../../../src/jobs/assistant/interview';

const NOW = Date.UTC(2026, 11, 28, 12);
const snapshot: SubmittedApplicationSnapshot = {
  jobId: 'job-1', employer: 'Northwind Clinics', requisitionId: 'REQ-42', title: 'Staff Accountant',
  submittedAt: NOW - 5000, confirmationRef: 'CONF-778899',
  resume: { id: 'resume-1', version: 'v2', text: 'Original resume text — José' },
  coverLetter: { version: 'v1', text: 'Original cover letter' },
  answers: [{ id: 'why_company', question: 'Why this company?', version: 'v1', text: 'Submitted answer text' }],
  posting: 'Staff Accountant: reconciliations, month-end close and Excel.',
};

describe('interview preparation and follow-up (Part 2 section 6)', () => {
  it('reopens the exact submitted documents and answers after the resume changes', () => {
    expect(() => openInterviewPrep({ snapshot: { ...snapshot, confirmationRef: 'pending' }, invitationAt: NOW })).toThrow(/confirmed submission/);
    const opened = openInterviewPrep({
      snapshot,
      invitationAt: NOW + 1000,
      currentResume: { id: 'resume-2', version: 'v3', text: 'Updated resume text' },
    });
    const pack = buildInterviewPack(opened, {
      postedPay: '$65,000 - $75,000', approvedRange: { min: 70000, max: 80000 }, interviewerName: 'Jordan',
      marketSources: [{ label: 'State survey', value: '$72,000', url: 'https://example.test/survey' }],
    });
    expect(pack.usesSubmission.resumeVersion).toBe('v2');
    expect(pack.usesSubmission.resumeId).toBe('resume-1');
    expect(pack.usesSubmission.confirmationRef).toBe('CONF-778899');
    expect(pack.usesSubmission.answerVersions).toEqual({ why_company: 'v1' });
    expect(opened.snapshot.resume.text).toBe('Original resume text — José');
    expect(opened.currentResume?.text).toBe('Updated resume text');
    expect(pack.notices.join(' ')).toMatch(/current resume differs/i);
    expect(pack.notices.join(' ')).toMatch(/exact submitted version/i);
    expect(submittedAnswerText(opened, 'why_company')).toBe('Submitted answer text');
    const behavioral = pack.likelyQuestions.find((item) => item.kind === 'behavioral');
    expect(behavioral?.question).toBe('Why this company?');
    expect(behavioral?.evidenceAnswer).toBe('Submitted answer text');
    expect(behavioral?.followUps.length).toBe(3);
    expect(pack.technicalPractice.some((item) => /reconcile/i.test(item.prompt))).toBe(true);
    expect(pack.questionsForInterviewer.length).toBeGreaterThanOrEqual(3);
    expect(pack.salaryNotes.postedPay).toBe('$65,000 - $75,000');
    expect(pack.salaryNotes.approvedRange).toBe('$70,000 - $80,000');
    expect(pack.salaryNotes.marketSources).toHaveLength(1);
    expect(pack.salaryNotes.suggestedQuestion).toContain('$65,000 - $75,000');
    expect(pack.salaryNotes.note).toMatch(/approved facts/i);
    expect(pack.thankYouDraft).toMatch(/^Dear Jordan,/);
    expect(pack.thankYouDraft).toContain('[Add one specific detail from the conversation.]');
    expect(pack.thankYouDraft).toContain('Staff Accountant');
    expect(pack.sending.action).toBeNull();
    expect(pack.sending.note).toMatch(/Sending is separate/i);
    expect(pack.voiceMock.enabled).toBe(true);
    expect(pack.voiceMock.turns.length).toBeGreaterThanOrEqual(1);
    expect(pack.voiceMock.turns[0].followUps).toEqual(expect.arrayContaining(['What did you personally do?']));
  });

  it('appends refreshed research without rewriting the submitted record, and never assumes pay', () => {
    const opened = openInterviewPrep({ snapshot, invitationAt: NOW + 1000 });
    const fresh = {
      researchedAt: NOW + 2000, brief: 'Fresh verified briefing about the clinic group.', verifiedIdentity: true,
      priorities: [{ priority: 'Clean month-end close', sources: [{ title: 'Careers', url: 'https://example.test/careers' }] }],
      facts: [{ claim: 'Opened a new clinic', kind: 'employer_claim' as const, url: 'https://example.test/new', date: '2026-12-27' }],
      unknown: ['Local pay band'],
    };
    const refreshed = refreshEmployerResearch(opened, fresh, NOW + 2000);
    expect(refreshed.snapshot).toEqual(opened.snapshot);
    expect(refreshed.snapshot.resume.text).toBe('Original resume text — José');
    expect(refreshed.researchHistory).toHaveLength(1);
    expect(refreshed.history).toHaveLength(2);
    expect(refreshed.history[1].event).toMatch(/submitted application record was not rewritten/i);
    expect(opened.researchHistory).toHaveLength(0);
    const pack = buildInterviewPack(refreshed);
    expect(pack.companyBriefing).toContain('Fresh verified briefing');
    expect(pack.companyBriefing).toContain('Priority: Clean month-end close');
    expect(pack.likelyQuestions.some((item) => item.kind === 'role' && item.question.includes('Clean month-end close'))).toBe(true);
    expect(pack.questionsForInterviewer.some((item) => /local pay band/i.test(item))).toBe(true);
    expect(pack.salaryNotes.approvedRange).toBeUndefined();
    expect(pack.salaryNotes.note).toMatch(/No approved range is on file/);
    expect(pack.salaryNotes.note).toMatch(/No market source is on file/);
    expect(pack.salaryNotes.suggestedQuestion).not.toMatch(/\$/);
    expect(pack.sending.action).toBeNull();
    expect(refreshed.snapshot).toEqual(snapshot);
  });
});

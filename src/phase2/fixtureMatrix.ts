/**
 * Phase 2.2 minimum end-to-end fixture list. Each row names the automated suite that covers it, or why it is
 * blocked in this build environment. A blocked row stays visible; it is never counted as passed.
 */
export type FixtureState = 'covered' | 'blocked';

export interface MinimumFixture {
  id: string;
  title: string;
  state: FixtureState;
  /** Checks that run here, with local fakes at hardware and service edges. */
  automated: string[];
  /** Checks that need a real device, OS or service and were not run in this VM. */
  blockedChecks: string[];
  /** Existing Jest suites that exercise this scenario. */
  suites: string[];
}

export const MINIMUM_FIXTURES: readonly MinimumFixture[] = [
  {
    id: 'resume-roast',
    title: 'Resume Roast',
    state: 'covered',
    automated: ['ATS checklist, resume evidence and intake validation run on sample resume and posting text.'],
    blockedChecks: ['Real device file picker and OCR of a scanned resume were not run.'],
    suites: ['__tests__/unit/roundtable/resumeRoast.test.ts', '__tests__/integration/roundtable.resumeRoast.rendered.test.tsx'],
  },
  {
    id: 'deep-research',
    title: 'Deep research',
    state: 'covered',
    automated: ['Search plans, dated evidence, source appendix and citation checks run with fixed sources.'],
    blockedChecks: ['Live web search and a live remote provider were not run.'],
    suites: ['__tests__/integration/atlas/deepResearch.integration.test.ts', '__tests__/integration/atlas/deepResearchChatAnswer.integration.test.ts'],
  },
  {
    id: 'accountant',
    title: 'Accountant',
    state: 'covered',
    automated: ['Bank CSV import, vendor rules, review answer and a second categorise pass run locally.'],
    blockedChecks: ['Real bank files, a native file picker and a signed PDF viewer were not run on a device.'],
    suites: ['__tests__/unit/accounting/bankImport.test.ts', '__tests__/unit/accounting/bankReconcile.test.ts', '__tests__/unit/accounting/invoicePdf.test.ts'],
  },
  {
    id: 'coding-agent',
    title: 'Coding agent',
    state: 'covered',
    automated: ['Exact edit, diff and approval text run on a small source file in memory.'],
    blockedChecks: ['A real Windows shell, sandbox and repository build were not run.'],
    suites: ['__tests__/unit/coding/exactEdit.test.ts', '__tests__/integration/coding/stagedCoding.test.ts', '__tests__/unit/coding/codingStallRecovery.test.ts'],
  },
  {
    id: 'study',
    title: 'Study guide',
    state: 'covered',
    automated: ['A lesson and quiz build a printable study guide with the answer and reason.'],
    blockedChecks: ['A real PDF engine and a printed page check were not run.'],
    suites: ['__tests__/unit/studyGuide.test.ts', '__tests__/integration/study/answerStrictness.rendered.test.tsx'],
  },
  {
    id: 'document-analysis',
    title: 'Document analysis',
    state: 'covered',
    automated: ['A clause comparison finds a changed figure and keeps an unchanged line; invented quotes are refused.'],
    blockedChecks: ['A real long-PDF extraction, local embedding model and rendered answer were not run on a device.'],
    suites: ['__tests__/unit/documentCompare.test.ts', '__tests__/integration/documentQA.rendered.test.tsx'],
  },
  {
    id: 'podcast-voice',
    title: 'Podcast and voice',
    state: 'covered',
    automated: ['Host voice choice and speech span run on fixed audio samples.'],
    blockedChecks: ['Native audio focus, neural voice download and speaker playback were not run.'],
    suites: ['__tests__/unit/atlasVoice/podcastAudio.test.ts', '__tests__/integration/coursePodcast.rendered.test.tsx'],
  },
  {
    id: 'image',
    title: 'Image',
    state: 'covered',
    automated: ['Support-file format checks accept a VAE and refuse an unsupported LoRA file.'],
    blockedChecks: ['A real image model, GPU or NPU generation and the saved image preview were not run.'],
    suites: ['__tests__/unit/imageSupportActions.test.ts', '__tests__/unit/services/imageGenerator.test.ts'],
  },
  {
    id: 'call-camera',
    title: 'Call and camera',
    state: 'blocked',
    automated: [],
    blockedChecks: ['Camera and microphone hardware, native call audio and live camera frames are not available in this VM.'],
    suites: ['__tests__/unit/callLaunch.test.ts', '__tests__/unit/liveCameraSession.test.ts'],
  },
  {
    id: 'windows-email',
    title: 'Windows email',
    state: 'covered',
    automated: ['The Windows agent invoice fixture reads, writes and reopens a spreadsheet, then drafts an email without sending.'],
    blockedChecks: ['A real Windows desktop host, Outlook or mail client and a real send button were not run.'],
    suites: ['__tests__/integration/phase2/windowsAgentInvoice.test.ts'],
  },
  {
    id: 'scheduled-jobs',
    title: 'Scheduled jobs',
    state: 'covered',
    automated: ['A reminder time, due check and SMS schedule run with fixed local clock values.'],
    blockedChecks: ['A native background alarm, boot restore and device notification were not run.'],
    suites: ['__tests__/unit/schedule/quickReminder.test.ts', '__tests__/unit/smsSchedulePolicy.test.ts', '__tests__/integration/schedule/quietHoursWaitsTasks.test.ts'],
  },
  {
    id: 'dating-sim',
    title: 'Dating sim (Visual Novel)',
    state: 'covered',
    automated: ['A story lesson session starts, answers a question and shows a reaction with no native bridge.'],
    blockedChecks: ['A device visual check of portraits, scenes and touch targets was not run.'],
    suites: ['__tests__/integration/visualNovel/visualNovelFlow.test.ts'],
  },
];

export function fixtureById(id: string): MinimumFixture | undefined {
  return MINIMUM_FIXTURES.find((fixture) => fixture.id === id);
}

/**
 * An exam's skills apply in that exam's project chats on their own, and nowhere else. Real stores and the real exam setup; only the
 * phone's storage is the boundary.
 */
import { installNativeBoundary } from '../../harness/nativeBoundary';

beforeEach(() => { jest.resetModules(); installNativeBoundary({ fs: true }); });
const load = () => ({
  setup: require('../../../src/cpa/setup'), cpa: require('../../../src/cpa/store').useCpa, skills: require('../../../src/skills/skillsStore').useSkills,
  agentSkills: require('../../../src/skills/agentSkills'), select: require('../../../src/skills/selectSkills'),
});
const ASK = 'Teach me this exam topic like a tutor: adverse possession';
const noteFor = (m: ReturnType<typeof load>, projectId: string | null) => m.select.skillsNote(ASK, m.agentSkills.skillsFor(null, projectId), { contextTokens: 8192, specialist: m.agentSkills.specialistSkillNames(null, projectId) });

it('the bar exam project gets the bar skills, a CPA exam project the CPA skills, and any other project nothing extra', () => {
  const m = load();
  m.setup.setupCpaExam('BAR');
  m.setup.setupCpaExam('FAR');
  const bar = m.cpa.getState().exams.BAR.projectId;
  const far = m.cpa.getState().exams.FAR.projectId;
  expect(bar).toBeTruthy();
  expect(m.agentSkills.skillsFor(null, bar).map((s: any) => s.name)).toEqual(expect.arrayContaining(['bar-exam-tutor', 'irac-essay-coach', 'case-brief']));
  expect(m.agentSkills.skillsFor(null, far).map((s: any) => s.name)).toEqual(expect.arrayContaining(['cpa-exam-tutor', 'cpa-mcq-coach']));
  expect(m.agentSkills.skillsFor(null, far).map((s: any) => s.name)).not.toContain('bar-exam-tutor');
  expect(m.agentSkills.skillsFor(null, 'some-other-project')).toEqual([]);
  expect(m.agentSkills.skillsFor(null, null)).toEqual([]);
});

it('uses the exam tutor skill in the exam project chat, not in another chat, and respects a skill the person switched off', () => {
  const m = load();
  m.setup.setupCpaExam('BAR');
  const bar = m.cpa.getState().exams.BAR.projectId;
  expect(noteFor(m, bar)).toContain('SKILL "bar-exam-tutor"');
  expect(noteFor(m, 'some-other-project')).toBe('');
  expect(noteFor(m, null)).toBe('');
  // Installed and switched off: it stays off in the exam's own project.
  const tutor = require('../../../src/skills/library').SKILL_LIBRARY.find((s: any) => s.name === 'bar-exam-tutor');
  m.skills.getState().add(tutor);
  m.skills.getState().setEnabled('bar-exam-tutor', false);
  expect(noteFor(m, bar)).not.toContain('SKILL "bar-exam-tutor"');
});

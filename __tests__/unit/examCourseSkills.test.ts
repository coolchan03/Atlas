import { skillsFor } from '../../src/skills/agentSkills';
import { useCpa } from '../../src/cpa/store';
import { examCodeOfCourse } from '../../src/skills/projectSkills';

describe('exam skills belong to the exam course', () => {
  it('a chat from a CPA or Bar course gets that exam\'s skills, and any other chat gets none of them', () => {
    expect(skillsFor(null, null, 'BAR').map((s) => s.name)).toEqual(expect.arrayContaining(['bar-exam-tutor', 'irac-essay-coach']));
    expect(skillsFor(null, null, 'FAR').map((s) => s.name)).toEqual(expect.arrayContaining(['cpa-exam-tutor']));
    expect(skillsFor(null, null, undefined).map((s) => s.name)).not.toContain('bar-exam-tutor');
  });
  it('finds the exam a course teaches', () => {
    useCpa.setState({ exams: { BAR: { topics: [], courseId: 'course-1' } } as any });
    expect(examCodeOfCourse('course-1')).toBe('BAR');
    expect(examCodeOfCourse('other')).toBeUndefined();
  });
});

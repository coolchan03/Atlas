import { reviewResume } from '../../../src/resume/review';

it('flags a bullet that has no number', () => {
  const cv = 'Experience\n- Managed the warehouse team\n- Cut shipping errors by 30%\nEducation\nSkills';
  const findings = reviewResume(cv);
  expect(findings).toContain('Vague bullet, add a number: "Managed the warehouse team"');
  expect(findings.some((f) => f.includes('30%'))).toBe(false);
});

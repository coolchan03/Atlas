import { missingKeywords } from '../../../src/resume/tailor';

it('lists a posting keyword the resume is missing', () => {
  const resume = 'Platform engineer. Built Python services and Terraform modules.';
  const posting = 'We need an engineer with Python, Terraform and Kubernetes experience running Kubernetes clusters.';
  expect(missingKeywords(resume, posting)).toContain('kubernetes');
  expect(missingKeywords(resume, posting)).not.toContain('python');
});

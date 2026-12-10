import { aboutFromResume } from '../../../src/resume/aboutFromResume';

it('fills the name and job title from pasted resume text', () => {
  const cv = 'Jane Okafor\nSenior Data Engineer\njane@example.com\n\nExperience\n- Built pipelines';
  expect(aboutFromResume(cv)).toEqual({ name: 'Jane Okafor', work: 'Senior Data Engineer' });
});

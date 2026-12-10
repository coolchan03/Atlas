/** The resume tool definitions. Behaviour lives in src/resume/resumeTools.ts. */
import { ToolDefinition } from './types';

export const RESUME_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'fill_about_from_resume',
    name: 'fill_about_from_resume',
    displayName: 'Fill about me from resume',
    icon: 'user',
    description: 'Read the name and current job title from pasted resume or CV text and fill the empty About me fields. Fields already filled are kept. Use it when the person pastes a resume and asks you to learn about them.',
    parameters: { text: { type: 'string', description: 'The full resume or CV text', required: true } },
  },
  {
    id: 'review_resume',
    name: 'review_resume',
    displayName: 'Review resume',
    icon: 'file-text',
    description: 'Check pasted resume text for missing sections (Experience, Education, Skills) and work bullets with no number. Returns the findings. Quote the findings back to the person; do not invent others.',
    parameters: { text: { type: 'string', description: 'The full resume text', required: true } },
  },
  {
    id: 'tailor_to_posting',
    name: 'tailor_to_posting',
    displayName: 'Tailor to job posting',
    icon: 'target',
    description: 'List the main words a job posting uses that the resume does not contain, so the person can add the ones that are true for them. Never add a skill the person does not have.',
    parameters: {
      resume: { type: 'string', description: 'The resume text', required: true },
      posting: { type: 'string', description: 'The job posting text', required: true },
    },
  },
];

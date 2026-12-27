/** The tool definitions for approvals and form autofill. Behaviour lives in approvalQueue.ts and browserTools.ts. */
import { ToolDefinition } from './types';

export const DRAFT_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'check_continuity',
    name: 'check_continuity',
    displayName: 'Check story continuity',
    icon: 'git-merge',
    description:
      'Check a new story chapter against the story documents in this chat\'s project before it is saved: characters, places and timeline. Returns the problems it finds (or none). Call it before saving a chapter to the project, and tell the person what it found.',
    parameters: {
      chapter: { type: 'string', description: 'The full text of the new chapter', required: true },
    },
  },
  {
    id: 'morning_digest',
    name: 'morning_digest',
    displayName: "What's blocking",
    icon: 'alert-circle',
    description:
      "List what is waiting on the person right now: failed GitHub checks, open pull requests on their listed repos, drafts waiting in Approvals, and reminders still due today. Use it when they ask what's blocking them, what's next, or what needs them.",
    parameters: {},
  },
  {
    id: 'queue_for_approval',
    name: 'queue_for_approval',
    displayName: 'Prepare a draft for approval',
    icon: 'check-square',
    description:
      'Prepare a message, post or form text for the person to read and send themselves. It goes to their Approvals list, where one tap opens the share sheet. Use this instead of sending anything yourself when the person wants a draft reviewed first.',
    parameters: {
      title: {
        type: 'string',
        description: 'A short name for the draft, e.g. "Reply to Sam"',
        required: true,
      },
      body: {
        type: 'string',
        description: 'The full text of the draft',
        required: true,
      },
    },
  },
  {
    id: 'browse_autofill',
    name: 'browse_autofill',
    displayName: 'Fill in a form from the profile',
    icon: 'user',
    description:
      "Fill the empty fields of the page open in Atlantis's browser (name, email, phone, address, city, postcode) from the person's autofill profile, and a cover letter field from a saved job's cover letter when job is given. The person is asked before each field is filled. It never submits the form: after it, read the page and ask the person before pressing send or submit. On a site where the person turned on submitting applications, pressing Submit or Apply does not ask.",
    requiresNetwork: true, needsWebView: true,
    parameters: { job: { type: 'string', description: 'Company or job title of the saved job whose cover letter to fill into a cover letter field (optional)' } },
  },
];

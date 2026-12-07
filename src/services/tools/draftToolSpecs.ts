/** The tool definitions for approvals and form autofill. Behaviour lives in approvalQueue.ts and browserTools.ts. */
import { ToolDefinition } from './types';

export const DRAFT_TOOL_SPECS: ToolDefinition[] = [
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
      "Fill the empty fields of the page open in Atlas's browser (name, email, phone, address, city, postcode) from the person's autofill profile. The person is asked before each field is filled. It never submits the form: after it, read the page and ask the person before pressing send or submit.",
    requiresNetwork: true,
    parameters: {},
  },
];

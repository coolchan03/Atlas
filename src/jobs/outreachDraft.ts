/**
 * Drafts a short introduction email for a job or a lead. It only writes the text. Nothing here sends anything:
 * the person reads the draft and presses send themselves, so every outgoing message has their yes.
 */
export interface OutreachInput {
  yourName: string;
  role: string;
  company: string;
  /** Where the contact address came from. Shown with the draft so the person can check it. */
  addressSource?: string;
  contactName?: string;
}

export interface OutreachDraft {
  subject: string;
  body: string;
  /** Always true: a draft is never sent without the person's own yes. */
  needsApproval: true;
  /** Shown beside the draft, so the person can see where the address came from. */
  addressSource?: string;
}

export function buildIntroDraft(input: OutreachInput): OutreachDraft {
  const greeting = input.contactName?.trim() ? `Hello ${input.contactName.trim()},` : 'Hello,';
  const body = [
    greeting,
    '',
    `I am applying for the ${input.role} role at ${input.company}, and I wanted to put my application in front of you directly.`,
    '',
    'My resume is attached. I would welcome a short conversation about the role, if it suits you.',
    '',
    'Thank you for your time.',
    '',
    input.yourName,
  ].join('\n');
  return {
    subject: `${input.role} application: ${input.yourName}`,
    body,
    needsApproval: true,
    addressSource: input.addressSource,
  };
}

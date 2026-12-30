/**
 * Reusable client documents (proposal, discovery call, onboarding, check-in) that draw from the saved Business
 * Profile. Unknown details stay as [bracketed] prompts, and pricing or claims are never invented. Text only.
 */
import type { BusinessProfile } from './businessProfile';

export type ClientTemplateKind = 'proposal' | 'discovery_call' | 'onboarding' | 'client_check_in';

export const CLIENT_TEMPLATES: ReadonlyArray<{ id: ClientTemplateKind; label: string; description: string }> = [
  { id: 'proposal', label: 'Proposal', description: 'Scope, approach and next steps for a prospective client' },
  { id: 'discovery_call', label: 'Discovery call', description: 'Questions and an outline for the first call' },
  { id: 'onboarding', label: 'Onboarding', description: 'What happens after a client says yes' },
  { id: 'client_check_in', label: 'Client check-in', description: 'A short progress and feedback note' },
];

export interface ClientTemplateInput {
  kind: ClientTemplateKind;
  clientName?: string;
  date?: string;
  profile?: BusinessProfile;
}

const clean = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

const list = (values: unknown): string[] => (Array.isArray(values) ? values.map((v) => clean(v)).filter(Boolean) : []);

const place = (value: string, fallback: string): string => (value ? value : fallback);

/** Replaces any leftover [placeholder] with a clear prompt rather than guessing a value. */
function fillProfile(profile: BusinessProfile): Record<string, string> {
  const p = profile ?? ({} as BusinessProfile);
  const services = list(p.services);
  const approvedCopy = list(p.approvedCopy);
  return {
    business: place(clean(p.businessName), '[Your business name]'),
    area: place(clean(p.serviceArea), '[Your service area]'),
    website: place(clean(p.website), '[Your website]'),
    services: services.length ? services.join('; ') : '[List your approved services]',
    audience: list(p.idealClients).length ? list(p.idealClients).join('; ') : '[Describe your ideal clients]',
    claims: clean(p.canClaim) || '[State only claims you can support]',
    cannotClaim: clean(p.cannotClaim) ? `Do not claim: ${clean(p.cannotClaim)}.` : 'Do not add claims that are not approved.',
    approved: approvedCopy[0] ?? '',
    pricing: clean(p.pricingBoundaries) || '[Agree pricing and payment terms before sending]',
    capacity: clean(p.capacity) || '[State your capacity and start date]',
  };
}

/**
 * Renders one client template in plain markdown. Only saved profile facts are filled in; fees, outcomes, dates and
 * testimonials stay as [bracketed] prompts until the person fills them.
 */
export function renderClientTemplate(input: ClientTemplateInput): string {
  const f = fillProfile(input.profile ?? ({} as BusinessProfile));
  const client = clean(input.clientName) || '[Client name]';
  const date = clean(input.date) || '[Date]';
  const head = `# ${CLIENT_TEMPLATES.find((t) => t.id === input.kind)?.label ?? 'Client document'} — ${client}`;
  const footer = `\n\n---\nPrepared by ${f.business} · ${f.area} · ${f.website}\n${f.cannotClaim} Check every figure, fee and date with a person before sending.`;
  if (input.kind === 'proposal') {
    return [
      head,
      `Date: ${date}`, '',
      `Prepared for: ${client}`,
      `Prepared by: ${f.business} (${f.website})`, '',
      '## What you asked for', `[Summarise ${client}'s need in their own words]`, '',
      '## What we propose', `Services from our approved list: ${f.services}.`, `Who this is for: ${f.audience}.`, '',
      '## Scope', '- [Deliverable 1]', '- [Deliverable 2]', '',
      '## What we can promise', f.claims, f.cannotClaim, '',
      '## Timing and capacity', `${f.capacity}`, '',
      '## Investment', `${f.pricing}`, '',
      '## Next step', '[Say the single next step and date]',
      ...(f.approved ? ['', '## Approved wording', `"${f.approved}"`] : []),
    ].join('\n') + footer;
  }
  if (input.kind === 'discovery_call') {
    return [
      head,
      `Date: ${date}`, '',
      `Call with: ${client}`,
      `From: ${f.business}`, '',
      '## Purpose', `Understand what ${client} needs and decide together whether ${f.business} can help.`, '',
      '## Questions to ask', '1. What is happening now, and what would you like to change?', '2. What have you already tried?', '3. What deadline or event matters most?', '4. Who decides, and what does the budget look like?', '5. What would make this a clear win for you?', '',
      '## Fit check against our profile', `- Services we offer: ${f.services}`, `- Clients we serve best: ${f.audience}`, `- Exclusions: ${list(input.profile?.exclusions).join('; ') || '[Check your exclusions]'}`, '',
      '## Close', `Agree the next step: [send a proposal / schedule the next call / no fit]. Reminder: ${f.cannotClaim}`,
    ].join('\n') + footer;
  }
  if (input.kind === 'onboarding') {
    return [
      head,
      `Date: ${date}`, '',
      `Welcome, ${client}. Here is how we will work together with ${f.business}.`, '',
      '## Your services', `${f.services}`, '',
      '## What we need from you', '- [Access, files or information needed]', '- [A named contact for questions]', '',
      '## How we communicate', '- Main contact: [name and email]', '- Reply time: [state your usual reply time]', '- Meetings: [frequency and format]', '',
      '## Schedule and fees', `- Start date: [start date]`, `- Fees: ${f.pricing}`, '- [Milestones or check-in dates]', '',
      '## What we can promise', `${f.claims}`, `${f.cannotClaim}`, '',
      '## First two weeks', '1. [Kickoff step]', '2. [First review or delivery]', '3. [First check-in date]',
    ].join('\n') + footer;
  }
  return [
    head,
    `Date: ${date}`, '',
    `Hello ${client},`, '',
    `Here is a short update on our work together with ${f.business}.`, `Services: ${f.services}.`, '',
    '## Done since last time', '- [What was completed]', '',
    '## What is next', '- [Next step and date]', '',
    '## Where I need your input', '- [Question or decision]', '',
    '## Feedback', 'Is this still meeting what you need? Reply with any change you want, and I will adjust the plan.', '',
    `Regards,\n${f.business}\n${f.website}`,
  ].join('\n') + footer;
}

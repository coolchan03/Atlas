/**
 * The fixed parts of running the practice: intake questions and document lists per service, a fill-in template for
 * proposals and engagement letters, a setup checklist with official sources, and the pricing sums. Pure data and maths.
 * None of it is legal or tax advice; each list says to check the rules for the person's own state.
 */
import { money, type Client } from './clients';

export interface IntakeTemplate { id: string; label: string; questions: string[]; documents: string[] }

export const INTAKE_TEMPLATES: IntakeTemplate[] = [
  {
    id: 'bookkeeping', label: 'Bookkeeping',
    questions: ['What does the business do, and how long has it run?', 'What business structure is it (sole proprietor, LLC, S corp, partnership)?', 'Which bank accounts and cards does the business use?', 'What software are the books in now, if any?', 'How far behind are the books?', 'Do you have employees or contractors?', 'Do you collect sales tax?', 'How often do you want reports, and which ones?'],
    documents: ['Bank and card statements for the period', 'Last year\'s tax return', 'Access to the current bookkeeping software', 'Loan statements', 'Payroll reports', 'Sales tax filings'],
  },
  {
    id: 'tax', label: 'Tax preparation',
    questions: ['Who is filing, and what filing status did you use last year?', 'Did anything change this year (move, marriage, child, new job, business)?', 'Do you own a home or rent?', 'Do you have income from a business, rental, investments or crypto?', 'Did you receive any letters from the IRS or the state?', 'How would you like your refund or payment handled?'],
    documents: ['Last year\'s federal and state returns', 'W-2 and 1099 forms', 'Statements for interest, dividends and sales of investments', 'Mortgage interest statement (Form 1098)', 'Childcare and education costs', 'Records of business income and costs', 'Any letters from the IRS or the state'],
  },
  {
    id: 'consulting', label: 'Consulting',
    questions: ['What problem do you want solved, in your words?', 'What does a good outcome look like in three months?', 'What has been tried already?', 'Who makes the decision, and who else is involved?', 'What is the budget and the timeline?', 'What information can you share with me?'],
    documents: ['Recent financial statements', 'Organisation chart or list of the people involved', 'Any earlier reports or plans on the problem'],
  },
];

export const intakeById = (id: string): IntakeTemplate | undefined => INTAKE_TEMPLATES.find((t) => t.id === id);

/** The questionnaire as plain text the person can copy into an email or form of their own. */
export function intakeText(t: IntakeTemplate, client: string, from: string): string {
  return [
    `Hi ${client},`, '', `To get started on your ${t.label.toLowerCase()}, could you answer these questions?`, '',
    ...t.questions.map((q, i) => `${i + 1}. ${q}`), '', 'And please send these documents, or tell me which ones do not apply:', '',
    ...t.documents.map((d) => `- ${d}`), '', `Thank you,`, from || '[your name]',
  ].join('\n');
}

export const DEFAULT_LETTER_TEMPLATE = [
  '# Engagement letter', '', '{{date}}', '', 'Dear {{client}},', '',
  'Thank you for choosing {{business}}. This letter sets out the work I will do for you.', '',
  '## Services', '{{services}}', '', '## Fees', '{{fee}}', '',
  '## What I need from you', 'Complete and accurate records, sent by the dates we agree. You remain responsible for the decisions and for the accuracy of what you give me.', '',
  '## What is not included', 'Anything not listed above, such as audits, legal advice or representation before a tax authority, unless we agree it in writing.', '',
  'If this matches your understanding, please sign below and return a copy.', '',
  '{{your_name}}', '{{business}}', '', 'Agreed: ______________________  Date: __________',
].join('\n');

const feeWords = (c: Client): string => (c.billing === 'hourly' ? `${money(c.feeCents)} per hour, billed monthly for the time recorded.` : c.billing === 'monthly' ? `${money(c.feeCents)} per month.` : `A fixed fee of ${money(c.feeCents)}.`);

/** Fills a letter or proposal template from the client. Unknown placeholders are left in brackets for the person. */
export function fillTemplate(template: string, c: Client, me: { name: string; business: string; now?: number }): string {
  const now = me.now ?? Date.now();
  const values: Record<string, string> = {
    client: c.name, date: new Date(now).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }),
    services: c.services.length ? c.services.map((s) => `- ${s}`).join('\n') : '[list the services]',
    fee: c.feeCents > 0 ? feeWords(c) : '[the fee]', your_name: me.name || '[your name]', business: me.business || '[your business name]',
  };
  return template.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (_, key: string) => values[key] ?? `[${key}]`);
}

export interface SetupItem { id: string; label: string; detail: string; source?: { title: string; url: string } }

export const SETUP_CHECKLIST: SetupItem[] = [
  { id: 'structure', label: 'Pick a business structure', detail: 'Sole proprietor, LLC or another form. Each has different tax and liability effects.', source: { title: 'SBA: Launch your business', url: 'https://www.sba.gov/business-guide/launch-your-business/register-your-business' } },
  { id: 'name', label: 'Register the business name', detail: 'With your state, and a trade name (DBA) if you use one.', source: { title: 'SBA: Register your business', url: 'https://www.sba.gov/business-guide/launch-your-business/register-your-business' } },
  { id: 'ein', label: 'Get an EIN', detail: 'Free from the IRS. Needed for a business bank account and if you hire.', source: { title: 'IRS: Get an EIN', url: 'https://www.irs.gov/businesses/small-businesses-self-employed/get-an-employer-identification-number' } },
  { id: 'ptin', label: 'Get or renew a PTIN', detail: 'Anyone paid to prepare federal tax returns needs one, renewed each year.', source: { title: 'IRS: PTIN requirements', url: 'https://www.irs.gov/tax-professionals/ptin-requirements-for-tax-return-preparers' } },
  { id: 'license', label: 'Check state and city licences', detail: 'Some states license tax preparers or bookkeepers; most cities need a business licence. Check your own state.' },
  { id: 'bank', label: 'Open a business bank account', detail: 'Keep business money apart from personal money.' },
  { id: 'insurance', label: 'Get professional liability insurance', detail: 'Errors and omissions cover for advice and bookkeeping mistakes.' },
  { id: 'security', label: 'Write a data security plan', detail: 'Tax preparers must protect client data. The IRS publishes guidance for small practices.' },
  { id: 'software', label: 'Choose software', detail: 'Bookkeeping, tax preparation, a secure client portal, and time tracking.' },
  { id: 'letters', label: 'Set up your engagement letter', detail: 'Use the template here, and have it checked for your state.' },
  { id: 'pricing', label: 'Set your prices', detail: 'Use the pricing helper below.' },
  { id: 'website', label: 'Make a simple website and listing', detail: 'Services, prices or a starting price, and how to book a call.' },
];

export interface PricingInput { targetIncomeCents: number; yearlyCostsCents: number; billableHoursPerWeek: number; weeksPerYear: number }
export interface PricingResult { hourlyCents: number; billableHours: number; monthlyPackage: (hoursPerMonth: number) => number; clientsToBreakEven: (monthlyFeeCents: number) => number | null }

/** The hourly rate that covers the target income and costs, and helpers for packages and break-even. */
export function pricing(p: PricingInput): PricingResult {
  const billableHours = Math.max(0, p.billableHoursPerWeek) * Math.max(0, p.weeksPerYear);
  if (billableHours <= 0) throw new Error('Billable hours must be more than zero.');
  const hourlyCents = Math.ceil((p.targetIncomeCents + p.yearlyCostsCents) / billableHours);
  return {
    hourlyCents, billableHours,
    monthlyPackage: (hoursPerMonth) => Math.round(hourlyCents * hoursPerMonth),
    clientsToBreakEven: (monthlyFeeCents) => (monthlyFeeCents > 0 ? Math.ceil(p.yearlyCostsCents / (monthlyFeeCents * 12)) : null),
  };
}

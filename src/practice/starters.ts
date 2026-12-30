/** Ready-made templates and a start-a-business plan. Wording to edit, not legal or tax advice. */
import { saveRecord, type BusinessRecord, type RecordDraft } from './register';

const template = (title: string, body: string): RecordDraft => ({ kind: 'template', title, status: 'Draft', due: '', fields: { body } });

export const STARTER_TEMPLATES: RecordDraft[] = [
  template('New enquiry reply', 'Hi [name],\n\nThanks for getting in touch about [need]. Could we talk for 20 minutes on [two times]? Before then it would help to know [question].\n\n[your name]'),
  template('Follow-up after no reply', 'Hi [name],\n\nChecking whether [topic] is still on your list. If the timing is wrong, tell me and I will close it off.\n\n[your name]'),
  template('Payment reminder', 'Hi [name],\n\nInvoice [number] for [amount], sent on [date], is still open. Could you let me know when to expect it? If it has already gone, thank you and please ignore this.\n\n[your name]'),
  template('Records request', 'Hi [name],\n\nTo finish [work] for [period] I still need:\n- [item]\n- [item]\n\nSending them by [date] keeps us on schedule.\n\n[your name]'),
  template('Asking for a review', 'Hi [name],\n\nIf the work on [project] was useful, a short review would help others find us: [link]. No pressure either way.\n\n[your name]'),
];

const PLAN: Array<[string, string]> = [
  ['Write one page: who you help, with what, and what you charge', 'Business profile holds these.'],
  ['Choose a business structure and name', 'Compare on your state and IRS or national sites.'],
  ['Register the business and get a tax number', 'Use the official government site, not a paid reseller.'],
  ['Check licences, permits and local rules', 'City, county and state can each differ.'],
  ['Open a business bank account', 'Keep business money apart from the first day.'],
  ['Set up bookkeeping and keep receipts', 'Records, Expenses.'],
  ['Get insurance quotes', 'General liability and professional liability.'],
  ['Write your engagement letter and pricing', 'Practice, Setup and Pricing.'],
  ['Put up a simple website or profile', 'One page with services and contact.'],
  ['List 20 possible clients and contact five', 'Lead queue.'],
];

const dayAfter = (from: string, days: number): string => new Date(Date.parse(`${from}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

const addMissing = (list: BusinessRecord[], drafts: RecordDraft[], now: number): BusinessRecord[] =>
  drafts.reduce((all, draft) => (all.some((r) => r.kind === draft.kind && r.title === draft.title) ? all : saveRecord(all, draft, now)), list);

export const addStarterTemplates = (list: BusinessRecord[], now = Date.now()): BusinessRecord[] => addMissing(list, STARTER_TEMPLATES, now);

/** The start-up steps as admin tasks, one a week from `from`. Steps already there are left alone. */
export const addLaunchPlan = (list: BusinessRecord[], from: string, now = Date.now()): BusinessRecord[] =>
  addMissing(list, PLAN.map(([title, notes], i) => ({ kind: 'admin' as const, title, status: 'To do', due: dayAfter(from, 7 * (i + 1)), fields: { notes } })), now);

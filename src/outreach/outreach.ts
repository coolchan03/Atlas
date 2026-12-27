/**
 * Built-in sales outreach for Business projects: prospects, drafts, approvals and replies, all on the device.
 * Atlantis never sends: you approve a draft, then send it from your own mail app.
 */

export type ProspectStage = 'new' | 'drafted' | 'approved' | 'sent' | 'replied' | 'opt_out';

export interface Prospect {
  id: string;
  name: string;
  company: string;
  email: string;
  /** Where the facts about this person came from (a page, a referral, a form). */
  source: string;
  notes: string;
  stage: ProspectStage;
  subject: string;
  draft: string;
  createdAt: number;
  updatedAt: number;
}

export const MAX_PROSPECTS = 500;

export const PROSPECT_STAGES: Array<{ id: ProspectStage; label: string }> = [
  { id: 'new', label: 'New' },
  { id: 'drafted', label: 'Draft ready' },
  { id: 'approved', label: 'Approved' },
  { id: 'sent', label: 'Sent' },
  { id: 'replied', label: 'Replied' },
  { id: 'opt_out', label: 'Opted out' },
];

export const stageLabel = (stage: ProspectStage): string => PROSPECT_STAGES.find((s) => s.id === stage)?.label ?? 'New';

export const isEmail = (text: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.trim());

const clean = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

let seq = 0;
const nextId = (): string => `p-${Date.now().toString(36)}-${(seq++).toString(36)}`;

export interface ProspectInput { name?: unknown; company?: unknown; email?: unknown; source?: unknown; notes?: unknown }

export function newProspect(input: ProspectInput): Prospect {
  const now = Date.now();
  return {
    id: nextId(),
    name: clean(input.name),
    company: clean(input.company),
    email: clean(input.email),
    source: clean(input.source),
    notes: clean(input.notes),
    stage: 'new',
    subject: '',
    draft: '',
    createdAt: now,
    updatedAt: now,
  };
}

/** A person or company already on the list with the same email, or the same name and company. */
export function duplicateOf(list: Prospect[], input: ProspectInput, ignoreId?: string): Prospect | undefined {
  const email = clean(input.email).toLowerCase();
  const name = clean(input.name).toLowerCase();
  const company = clean(input.company).toLowerCase();
  return list.find((p) => {
    if (p.id === ignoreId) return false;
    if (email && p.email.trim().toLowerCase() === email) return true;
    return !!name && p.name.toLowerCase() === name && p.company.toLowerCase() === company;
  });
}

/** One match by name, company or email. Returns null when nothing or more than one matches. */
export function findProspect(list: Prospect[], who: string): Prospect | null {
  const q = who.trim().toLowerCase();
  if (!q) return null;
  const exact = list.filter((p) => p.name.toLowerCase() === q || (!!p.email && p.email.toLowerCase() === q));
  if (exact.length === 1) return exact[0];
  const hits = list.filter((p) => `${p.name} ${p.company}`.toLowerCase().includes(q) || (!!p.email && p.email.toLowerCase().includes(q)));
  return hits.length === 1 ? hits[0] : null;
}

export function outreachSummary(list: Prospect[]): Record<ProspectStage, number> {
  const counts: Record<ProspectStage, number> = { new: 0, drafted: 0, approved: 0, sent: 0, replied: 0, opt_out: 0 };
  for (const p of list) counts[p.stage]++;
  return counts;
}

/** True when a draft may be sent: approved, has an email and a body, and the person has not opted out. */
export const canSend = (p: Prospect): boolean => p.stage === 'approved' && isEmail(p.email) && !!p.draft.trim();

/** The link that opens the person's mail app with the approved draft. Nothing is sent by Atlantis. */
export function mailtoLink(p: Prospect): string {
  const subject = encodeURIComponent(p.subject.trim());
  const body = encodeURIComponent(p.draft.trim());
  return `mailto:${p.email.trim()}?subject=${subject}&body=${body}`;
}

/** Moves a prospect to a stage the person controls in the screen. Returns a new object, or the same one when not allowed. */
export function setStage(p: Prospect, stage: ProspectStage): Prospect {
  if (p.stage === 'opt_out') return p;
  if (stage === 'approved' && !p.draft.trim()) return p;
  if (stage === 'sent' && p.stage !== 'approved') return p;
  return { ...p, stage, updatedAt: Date.now() };
}

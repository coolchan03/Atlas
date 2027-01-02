/**
 * Evidence-backed lead pipeline for Business projects: profile fit scoring with reasons, duplicate checks
 * against the project's own records, weekly pipeline review, and brand-voice outreach drafts that are
 * only ever shown for the person to review. Pure functions; stores and tools call them.
 *
 * Nothing here sends, posts, submits, joins or contacts anyone. No score is a promise that a poster is buying.
 */
import type { Lead, LeadSource } from '../leads/publicLeads';
import type { Client } from '../practice/clients';
import type { Prospect } from '../outreach/outreach';
import type { BusinessProfile } from './businessProfile';
export type { BusinessProfile } from './businessProfile';

export type EvidenceKind = 'direct' | 'inferred';
export type LeadReviewState = 'clear' | 'needs-review';
export type LeadQueueStatus = 'new' | 'researching' | 'qualified' | 'nurture' | 'contacted' | 'replied' | 'meeting' | 'proposal' | 'signed' | 'lost' | 'not-a-fit';

export const LEAD_QUEUE_STATUSES: ReadonlyArray<{ id: LeadQueueStatus; label: string }> = [
  { id: 'new', label: 'New' },
  { id: 'researching', label: 'Researching' },
  { id: 'qualified', label: 'Qualified' },
  { id: 'nurture', label: 'Keep in touch' },
  { id: 'contacted', label: 'Contacted' },
  { id: 'replied', label: 'Replied' },
  { id: 'meeting', label: 'Meeting' },
  { id: 'proposal', label: 'Proposal sent' },
  { id: 'signed', label: 'Won' },
  { id: 'lost', label: 'Lost' },
  { id: 'not-a-fit', label: 'Not a fit' },
];

/** Stages with nothing left to follow up. */
export const isClosedStage = (status?: LeadQueueStatus): boolean => status === 'signed' || status === 'lost' || status === 'not-a-fit';
/** Stages that mean the person was in touch, so the last contact date is stamped. */
export const CONTACT_STAGES: ReadonlyArray<LeadQueueStatus> = ['contacted', 'replied', 'meeting', 'proposal', 'signed', 'lost'];

export const queueStatusLabel = (status?: LeadQueueStatus): string =>
  LEAD_QUEUE_STATUSES.find((s) => s.id === status)?.label ?? 'New';

/** The lead facts used for scoring, so plain search results and stored leads share one path. */
export type LeadLike = Pick<Lead, 'title' | 'url' | 'source' | 'place'> & { id?: string; snippet?: string; postedAt?: number };

/** A record already in a project list (client, prospect or contact) that a lead may duplicate. */
export interface ExistingRecord {
  kind: 'client' | 'prospect' | 'contact';
  id?: string;
  name: string;
  source?: string;
  notes?: string;
  company?: string;
  email?: string;
  website?: string;
}

/** Existing project records passed to dedupe and scoring. */
export interface ProjectRecords {
  clients?: Array<Pick<Client, 'id' | 'name' | 'notes' | 'contact'> | { id?: string; name?: string; notes?: string; contact?: string }>;
  prospects?: Array<Pick<Prospect, 'id' | 'name' | 'company' | 'source' | 'notes'> | { id?: string; name?: string; company?: string; source?: string; notes?: string }>;
  contacts?: Array<{ id?: string; name?: string; company?: string; email?: string; website?: string; url?: string; notes?: string }>;
}

export interface LeadFit {
  fitConfidence: number;
  fitReasons: string[];
  matchedProfileTerms: string[];
  matchedSignals: string[];
  exclusionReasons: string[];
  evidenceKind: EvidenceKind;
  evidenceQuote?: string;
  reviewState: LeadReviewState;
  /** One plain paragraph for the queue and the model: what matched, how sure, and what needs a person. */
  rationale: string;
}

const SOURCE_LABEL: Record<LeadSource, string> = {
  reddit: 'Reddit', craigslist: 'Craigslist', hackernews: 'Hacker News', remotive: 'Remotive', web: 'Public web', minutes: 'Public meeting minutes',
};

const STOP = new Set([
  'the', 'and', 'for', 'with', 'you', 'your', 'are', 'who', 'want', 'need', 'needs', 'from', 'that', 'this', 'have', 'has',
  'our', 'their', 'looking', 'hire', 'hiring', 'about', 'near', 'help', 'small', 'local', 'more', 'not', 'but', 'can', 'will',
  'all', 'any', 'get', 'use', 'new', 'best', 'top', 'into', 'out', 'per', 'under', 'over', 'than', 'them', 'they', 'its', 'it\'s',
  'people', 'person', 'business', 'businesses', 'company', 'companies', 'service', 'services', 'work', 'working', 'offer', 'offers',
]);

const DIRECT_INTENT = /\b(need(?:s|ed)?|looking for|searching for|seeking|want(?:s|ed)?|hire|hiring|recommend(?:ation)?s?|anyone know|someone who|help (?:me |us )?with|in need of|wanted|quote|estimate|looking to|can anyone|does anyone|where can i find|who can)\b/i;

const termsOf = (text: string): string[] => [...new Set(String(text ?? '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w)))];

const clip = (text: string, n: number): string => (text.length > n ? `${text.slice(0, Math.max(0, n - 1)).trimEnd()}…` : text);

/** Plain profile terms grouped by where they came from, used for matching and search words. */
export function profileTerms(profile: BusinessProfile): { wants: string[]; needs: string[]; services: string[]; signals: string[]; exclusions: string[]; area: string[] } {
  const list = (values: unknown): string[] => (Array.isArray(values) ? values.map((v) => String(v ?? '').trim()).filter(Boolean) : []);
  return {
    wants: list(profile?.idealClients),
    needs: list(profile?.clientNeeds),
    services: list(profile?.services),
    signals: list(profile?.buyingSignals),
    exclusions: [...list(profile?.exclusions), ...list(profile?.disqualifiers)],
    area: list(profile?.serviceArea ? [profile.serviceArea] : []),
  };
}

/** Search words built from the saved profile. Returns '' when the profile has no audience, service or area yet. */
export function buildProfileSearchQuery(profile: BusinessProfile): string {
  const t = profileTerms(profile);
  const parts = [...t.wants.slice(0, 2), ...t.services.slice(0, 2), ...t.area.slice(0, 1)];
  return clip(parts.map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean).join(' '), 160);
}

/** The terms that decide an exclusion match (short, meaningful profile phrases). */
const exclusionTerms = (exclusions: string[]): string[] =>
  [...new Set(exclusions.flatMap((entry) => termsOf(entry).filter((w) => w.length > 3)).concat(exclusions.map((e) => e.toLowerCase().trim()).filter((e) => e.length > 2)))];

function exclusionReasonsFor(lower: string, exclusions: string[]): string[] {
  const reasons: string[] = [];
  for (const phrase of exclusions) {
    const hit = exclusionTerms([phrase]).find((w) => w && lower.includes(w));
    if (hit) reasons.push(`Mentions "${hit}" which the profile lists as an exclusion: ${clip(phrase, 100)}`);
  }
  return reasons;
}

function fitScore(parts: { matchedTerms: number; matchedSignals: number; direct: boolean; excluded: boolean }): number {
  let confidence = parts.matchedTerms ? Math.min(0.55, 0.24 * parts.matchedTerms) : 0;
  if (parts.matchedSignals) confidence = Math.min(0.7, confidence + 0.18);
  if (parts.direct) confidence = Math.min(0.95, confidence + 0.3);
  if (!parts.matchedTerms && !parts.matchedSignals) confidence = 0.15;
  if (parts.excluded) confidence = Math.min(confidence, 0.2);
  return Number(confidence.toFixed(2));
}

function findQuote(text: string, needles: string[]): string | undefined {
  const lower = text.toLowerCase();
  for (const needle of needles) {
    const at = lower.indexOf(needle.toLowerCase());
    if (at >= 0) {
      const start = Math.max(0, at - 50);
      const end = Math.min(text.length, at + needle.length + 90);
      return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`;
    }
  }
  return undefined;
}

/**
 * Scores how well a public lead fits the saved Business Profile. Direct evidence means the post itself asks for
 * help or names a need; otherwise the match is an inference and is marked for human review. A matched exclusion
 * forces low confidence and review, never an automatic reject.
 */
export function qualifyLeadForProfile(lead: LeadLike, profile: BusinessProfile, query = ''): LeadFit {
  const t = profileTerms(profile);
  const text = `${lead.title} ${lead.snippet ?? ''}`.trim();
  const lower = text.toLowerCase();
  const allFitTerms = [...t.wants, ...t.needs, ...t.services, ...t.signals, ...t.area];
  const wantWords = new Set([...t.wants, ...t.needs, ...t.services, ...t.area].flatMap(termsOf));
  const signalWords = new Set(t.signals.flatMap(termsOf));
  const queryWords = new Set(termsOf(query));
  const matchedWords = termsOf(text).filter((w) => wantWords.has(w) || queryWords.has(w));
  const matchedSignals = [...signalWords].filter((w) => lower.includes(w));
  const matchedProfileTerms = [...new Set([
    ...allFitTerms.filter((phrase) => phrase && lower.includes(phrase.toLowerCase())),
    ...matchedWords,
  ])].slice(0, 8);
  const exclusionReasons = exclusionReasonsFor(lower, t.exclusions);
  const direct = DIRECT_INTENT.test(text) && (matchedProfileTerms.length > 0 || matchedSignals.length > 0);
  const evidenceKind: EvidenceKind = direct ? 'direct' : 'inferred';
  const evidenceQuote = findQuote(text, [...matchedProfileTerms, ...matchedSignals]);
  const confidence = fitScore({ matchedTerms: matchedProfileTerms.length, matchedSignals: matchedSignals.length, direct, excluded: exclusionReasons.length > 0 });
  const fitReasons = reasonsForFit({ matchedProfileTerms, matchedSignals, direct, evidenceQuote, exclusionReasons, matchedWords, queryWords });
  const reviewState: LeadReviewState = exclusionReasons.length || evidenceKind === 'inferred' || confidence < 0.5 ? 'needs-review' : 'clear';
  const evidenceText = evidenceKind === 'direct'
    ? 'Direct evidence: the post states a need.'
    : 'Inferred match only: no explicit request was found, so a person should review it.';
  const rationale = [
    evidenceText,
    fitReasons.join(' '),
    `Confidence ${Math.round(confidence * 100)}%${exclusionReasons.length ? ' (exclusion matched)' : ''}.`,
    reviewState === 'needs-review' ? 'Marked for human review.' : 'Ready for a person to qualify.',
  ].filter(Boolean).join(' ');
  return { fitConfidence: confidence, fitReasons, matchedProfileTerms, matchedSignals, exclusionReasons, evidenceKind, ...(evidenceQuote ? { evidenceQuote } : {}), reviewState, rationale };
}

function reasonsForFit(input: {
  matchedProfileTerms: string[]; matchedSignals: string[]; direct: boolean; evidenceQuote?: string;
  exclusionReasons: string[]; matchedWords: string[]; queryWords: Set<string>;
}): string[] {
  const reasons: string[] = [];
  if (input.matchedProfileTerms.length) reasons.push(`Matches profile words: ${input.matchedProfileTerms.join(', ')}.`);
  if (input.matchedSignals.length) reasons.push(`Shows buying signals: ${input.matchedSignals.join(', ')}.`);
  if (input.direct && input.evidenceQuote) reasons.push(`Direct request in the post: "${clip(input.evidenceQuote, 140)}"`);
  if (!input.matchedProfileTerms.length && !input.matchedSignals.length) reasons.push('No saved profile words appear in the public text; only the search source matched.');
  if (input.matchedWords.some((w) => input.queryWords.has(w)) && !input.matchedProfileTerms.some((p) => input.matchedWords.includes(p))) reasons.push('Matches words from the search query.');
  return [...reasons, ...input.exclusionReasons];
}

/** Normalised page address used to spot the same post behind tracking or scheme changes. */
export function normalizeLeadUrl(url: string): string {
  return String(url ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[?#].*$/, '').replace(/\/+$/, '');
}

/** The public site of a URL (facebook.com, reddit.com...), for duplicate hints. */
export function domainOf(url: string): string {
  const clean = normalizeLeadUrl(url);
  return clean ? clean.split('/')[0] : '';
}

const normalizeName = (name: string): string => String(name ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** True when two names are equal or one contains the other and the shorter has at least 5 characters. */
export function namesLikelyMatch(a: string, b: string): boolean {
  const x = normalizeName(a);
  const y = normalizeName(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return short.length >= 5 && long.includes(short);
}

function recordSources(record: ExistingRecord): string[] {
  return [record.source, record.notes, record.website, record.email].map((v) => String(v ?? '')).filter(Boolean);
}

function recordMatchesLead(lead: LeadLike, record: ExistingRecord): boolean {
  if (!record.name) return false;
  const urlKey = normalizeLeadUrl(lead.url);
  const sources = recordSources(record);
  if (urlKey && sources.some((s) => s.toLowerCase().includes(urlKey))) return true;
  const domain = domainOf(lead.url);
  if (domain && sources.some((s) => normalizeLeadUrl(s).split('/')[0] === domain) && namesLikelyMatch(lead.title, record.name)) return true;
  return namesLikelyMatch(lead.title, record.name);
}

/** Lists existing project clients, prospects and contacts that may be the same organisation or person as the lead. */
export function findDuplicateRecord(lead: LeadLike, records: ProjectRecords = {}): ExistingRecord | undefined {
  const existing: ExistingRecord[] = [
    ...(records.clients ?? []).map((c) => ({ kind: 'client' as const, id: c.id, name: c.name ?? '', notes: c.notes, source: c.contact })),
    ...(records.prospects ?? []).map((p) => ({ kind: 'prospect' as const, id: p.id, name: p.name ?? '', company: p.company, source: p.source, notes: p.notes })),
    ...(records.contacts ?? []).map((c) => ({ kind: 'contact' as const, id: c.id, name: c.name ?? '', company: c.company, email: c.email, website: c.website ?? c.url, notes: c.notes })),
  ];
  return existing.find((record) => recordMatchesLead(lead, record));
}

/** Splits incoming public leads into those not already in a project list and the duplicates with their reason. */
export function dedupeAgainstRecords<T extends LeadLike>(leads: T[], records: ProjectRecords = {}): { unique: T[]; duplicates: Array<{ lead: T; duplicate: ExistingRecord }> } {
  const unique: T[] = [];
  const duplicates: Array<{ lead: T; duplicate: ExistingRecord }> = [];
  for (const lead of leads) {
    const duplicate = findDuplicateRecord(lead, records);
    if (duplicate) duplicates.push({ lead, duplicate });
    else unique.push(lead);
  }
  return { unique, duplicates };
}

const STAGE_FROM_LEAD: Record<string, string> = {
  'lead': 'Lead', 'proposal': 'Proposal sent', 'active': 'Active client', 'past': 'Past client',
};

/** One row of the simple pipeline view: who, stage, last contact, next step and its due date. */
export interface PipelineRow {
  id: string;
  name: string;
  source: 'lead' | 'client' | 'prospect';
  owner: string;
  stage: string;
  lastContactAt: number | null;
  nextStep: string;
  dueDate: string;
  reviewState?: LeadReviewState;
}

export interface LeadPipelineFields {
  queueStatus?: LeadQueueStatus;
  owner?: string;
  nextStep?: string;
  nextStepDue?: string;
  outreachDraft?: string;
  lastContactAt?: number;
  foundAt?: number;
  reviewState?: LeadReviewState;
  created?: boolean;
}

const isoDay = (at: number): string => {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const startOfLocalDay = (at: number): number => {
  const d = new Date(at);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** True when a YYYY-MM-DD due date is a real calendar day. */
export function isIsoDay(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? '').trim());
  if (!m) return false;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]);
}

type PipelineLead = LeadLike & LeadPipelineFields & { id: string; status?: string };

function leadPipelineRows(leads: PipelineLead[]): PipelineRow[] {
  return leads.filter((lead) => !(lead.status === 'dismissed' && lead.queueStatus !== 'signed')).map((lead) => ({
    id: lead.id, name: lead.title, source: 'lead' as const, owner: lead.owner ?? '',
    stage: queueStatusLabel(lead.queueStatus), lastContactAt: lead.lastContactAt ?? lead.foundAt ?? null,
    nextStep: lead.nextStep ?? '', dueDate: lead.nextStepDue ?? '', ...(lead.reviewState ? { reviewState: lead.reviewState } : {}),
  }));
}

function clientPipelineRows(clients: Client[]): PipelineRow[] {
  return clients.map((c) => {
    const next = c.deadlines.filter((d) => !d.done).sort((a, b) => a.due - b.due)[0];
    return {
      id: c.id, name: c.name, source: 'client' as const, owner: '', stage: STAGE_FROM_LEAD[c.stage] ?? c.stage,
      lastContactAt: c.updatedAt ?? c.createdAt ?? null, nextStep: next?.label ?? '', dueDate: next ? isoDay(next.due) : '',
    };
  });
}

function comparePipelineRows(a: PipelineRow, b: PipelineRow): number {
  if (a.dueDate !== b.dueDate) {
    if (!a.dueDate) return 1;
    if (!b.dueDate) return -1;
    return a.dueDate < b.dueDate ? -1 : 1;
  }
  return (b.lastContactAt ?? 0) - (a.lastContactAt ?? 0);
}

/** Builds pipeline rows from project leads, practice clients and outreach prospects, soonest due first. */
export function buildPipelineView(input: { leads?: PipelineLead[]; clients?: Client[]; prospects?: Prospect[] } = {}): PipelineRow[] {
  const prospectRows: PipelineRow[] = (input.prospects ?? []).map((p) => ({
    id: p.id, name: `${p.name}${p.company ? ` (${p.company})` : ''}`, source: 'prospect' as const, owner: '', stage: p.stage,
    lastContactAt: p.updatedAt ?? p.createdAt ?? null, nextStep: '', dueDate: '',
  }));
  return [...leadPipelineRows(input.leads ?? []), ...clientPipelineRows(input.clients ?? []), ...prospectRows].sort(comparePipelineRows);
}

export interface WeeklyMetrics {
  /** Extra replies, meetings, signed work or revenue the person enters from other channels. Never invented. */
  replies?: number;
  meetings?: number;
  signedWork?: number;
  revenueCents?: number;
}

export interface WeeklyPipelineReview {
  periodStart: string;
  periodEnd: string;
  newCandidates: number;
  qualifiedLeads: number;
  followUpsDue: Array<{ id: string; name: string; nextStep: string; dueDate: string; owner: string }>;
  replies: number;
  meetings: number;
  signedWork: number;
  revenueCents: number | null;
  conversion: { qualifiedToSigned: number | null };
  stages: Array<{ id: LeadQueueStatus; label: string; count: number }>;
  dataGaps: string[];
  summaryLines: string[];
}

const countOrZero = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0);

/**
 * Weekly pipeline review from saved records plus any numbers the person enters. It never estimates missing
 * figures: conversion is null with no qualified leads, and revenue is null until a person enters it.
 */
export function weeklyPipelineReview(input: {
  leads?: Array<LeadPipelineFields & { id: string; title: string; status?: string }>;
  clients?: Client[];
  prospects?: Prospect[];
  metrics?: WeeklyMetrics;
  now?: number;
} = {}): WeeklyPipelineReview {
  const now = input.now ?? Date.now();
  const today = startOfLocalDay(now);
  const weekAgo = today - 6 * 24 * 60 * 60 * 1000;
  const leads = (input.leads ?? []).filter((l) => l.status !== 'dismissed');
  const prospects = input.prospects ?? [];
  const metrics = input.metrics ?? {};
  const newCandidates = leads.filter((l) => typeof l.foundAt === 'number' && startOfLocalDay(l.foundAt) >= weekAgo).length;
  const qualifiedSet = new Set<LeadQueueStatus>(['qualified', 'contacted', 'replied', 'meeting', 'proposal', 'signed', 'lost']);
  const isQualified = (l: LeadPipelineFields & { status?: string }): boolean =>
    (l.queueStatus ? qualifiedSet.has(l.queueStatus) : l.status === 'saved');
  const qualifiedLeads = leads.filter(isQualified).length;
  const dueRows = leads
    .filter((l) => l.nextStep?.trim() && isIsoDay(l.nextStepDue ?? '') && (l.nextStepDue as string) <= isoDay(today) && !isClosedStage(l.queueStatus))
    .map((l) => ({ id: l.id, name: l.title, nextStep: l.nextStep!.trim(), dueDate: l.nextStepDue!, owner: l.owner ?? '' }))
    .sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0));
  const recordReplies = leads.filter((l) => l.queueStatus === 'replied').length + prospects.filter((p) => p.stage === 'replied').length;
  const recordMeetings = leads.filter((l) => l.queueStatus === 'meeting').length;
  const recordSigned = leads.filter((l) => l.queueStatus === 'signed').length;
  const replies = recordReplies + countOrZero(metrics.replies);
  const meetings = recordMeetings + countOrZero(metrics.meetings);
  const signedWork = recordSigned + countOrZero(metrics.signedWork);
  const revenueCents = typeof metrics.revenueCents === 'number' && Number.isFinite(metrics.revenueCents) && metrics.revenueCents >= 0
    ? Math.round(metrics.revenueCents) : null;
  const conversion = qualifiedLeads > 0 ? Number((signedWork / qualifiedLeads).toFixed(2)) : null;
  const stages = LEAD_QUEUE_STATUSES.map((s) => ({
    id: s.id, label: s.label,
    count: leads.filter((l) => (l.queueStatus ?? (l.status === 'saved' ? 'qualified' : 'new')) === s.id).length,
  }));
  const dataGaps: string[] = [];
  if (!metrics.replies && !recordReplies) dataGaps.push('No replies recorded in Atlantis or entered for this week.');
  if (revenueCents === null) dataGaps.push('No revenue entered; revenue stays blank instead of being estimated.');
  if (qualifiedLeads === 0) dataGaps.push('No qualified leads yet, so conversion cannot be shown.');
  if (!dueRows.length) dataGaps.push('No follow-ups are due from saved next steps.');
  const summaryLines = [
    `Week ${isoDay(weekAgo)} to ${isoDay(today)}: ${newCandidates} new candidate${newCandidates === 1 ? '' : 's'}, ${qualifiedLeads} qualified lead${qualifiedLeads === 1 ? '' : 's'}, ${dueRows.length} follow-up${dueRows.length === 1 ? '' : 's'} due.`,
    `Replies: ${replies}. Meetings: ${meetings}. Signed work: ${signedWork}. Revenue: ${revenueCents === null ? 'not entered' : `${(revenueCents / 100).toFixed(2)} (entered)`}.`,
    `Qualified-to-signed conversion: ${conversion === null ? 'not available' : `${Math.round(conversion * 100)}%`}. These come only from saved records and numbers you enter; they are not a forecast.`,
    `Activity: ${stages.map((s) => `${s.label} ${s.count}`).join(', ')}. Focus on conversations, follow-ups and signed work rather than reach alone.`,
  ];
  return {
    periodStart: isoDay(weekAgo), periodEnd: isoDay(today), newCandidates, qualifiedLeads, followUpsDue: dueRows,
    replies, meetings, signedWork, revenueCents, conversion: { qualifiedToSigned: conversion }, stages, dataGaps, summaryLines,
  };
}

export interface OutreachDraft { subject: string; body: string; boundary: string }

/** The rule shown beside every draft. */
export const OUTREACH_DRAFT_BOUNDARY = 'Draft only. Atlantis does not send messages, submit forms, join groups or contact anyone. Review it and send it yourself, following the platform rules and the profile contact rules.';

function outreachBits(profile: BusinessProfile) {
  const p = profile ?? ({} as BusinessProfile);
  const text = (v: unknown): string => String(v ?? '').trim();
  const services = Array.isArray(p.services) ? p.services.map((s) => String(s).trim()).filter(Boolean) : [];
  const tone = text(p.brandVoice || p.tone);
  return {
    businessName: text(p.businessName) || '[your business name]',
    hasBusinessName: !!text(p.businessName),
    idealClient: Array.isArray(p.idealClients) && p.idealClients[0] ? p.idealClients[0] : 'clients',
    relevant: services.length ? services.slice(0, 2).join(' and ') : '[the service you want to offer]',
    area: text(p.serviceArea), website: text(p.website), contactRule: text(p.contactRules?.[0]),
    voice: tone ? `Voice: ${tone}.` : 'Voice: clear and friendly.',
  };
}

function outreachBodyLines(lead: LeadLike & { evidenceQuote?: string }, bits: ReturnType<typeof outreachBits>): string[] {
  const quote = (lead.evidenceQuote || lead.snippet || '').replace(/\s+/g, ' ').trim();
  return [
    'Hello,',
    '',
    `I saw your public post "${clip(lead.title.trim(), 100)}" on ${SOURCE_LABEL[lead.source] ?? 'a public page'}${lead.place ? ` in ${lead.place}` : ''} (${lead.url}).`,
    ...(quote ? [`You wrote: "${clip(quote, 200)}"`] : []),
    '',
    `I work with ${bits.idealClient} through ${bits.businessName}, with ${bits.relevant}${bits.area ? ` in ${bits.area}` : ''}.`,
    'If it is useful, I can share a few practical next steps for what you described. Would a short call next week help?',
    '',
    'If this is not relevant, tell me and I will not follow up again.',
    '',
    bits.hasBusinessName ? bits.businessName : '[Your name]',
    ...(bits.website ? [bits.website] : []),
    ...(bits.contactRule ? [`[Check contact rules: ${clip(bits.contactRule, 120)}]`] : []),
  ];
}

/**
 * Drafts a short first message in the saved brand voice for the person to edit and send themselves.
 * It uses only profile facts and the public post, keeps unknown details as [bracketed] prompts, and never invents
 * results, prices, credentials or testimonials.
 */
export function draftOutreachInVoice(profile: BusinessProfile, lead: LeadLike & { evidenceQuote?: string; fitReasons?: string[] }): OutreachDraft {
  const bits = outreachBits(profile);
  const subject = `About your post: ${clip(lead.title.replace(/\s+/g, ' ').trim(), 70)}`;
  return { subject, body: outreachBodyLines(lead, bits).join('\n'), boundary: `${OUTREACH_DRAFT_BOUNDARY} ${bits.voice}` };
}


/**
 * Shared plain-data types for job discovery and employer research (audit handoff Part 2, sections 1 and 2).
 * No network, device or store code lives here.
 */

export type WorkArrangement = 'remote' | 'hybrid' | 'onsite';

/** The editable fields of one saved job search. */
export const FILTER_FIELDS = [
  'titles', 'responsibilities', 'minimumPay', 'locations', 'remoteStates', 'workArrangements',
  'hybridLocations', 'commutingDistance', 'seniority', 'employerSizes', 'industries', 'exclusions',
  'postingAge', 'directEmployers',
] as const;

export type FilterField = (typeof FILTER_FIELDS)[number];

export const FILTER_LABELS: Record<FilterField, string> = {
  titles: 'Job titles',
  responsibilities: 'Responsibilities and duties',
  minimumPay: 'Minimum pay',
  locations: 'Locations',
  remoteStates: 'Remote eligibility by state',
  workArrangements: 'Remote, hybrid or on-site',
  hybridLocations: 'Hybrid locations',
  commutingDistance: 'Commuting distance',
  seniority: 'Seniority',
  employerSizes: 'Employer size',
  industries: 'Industries',
  exclusions: 'Exclusions',
  postingAge: 'Posting age',
  directEmployers: 'Prefer direct employer applications',
};

export const WORK_ARRANGEMENTS: readonly WorkArrangement[] = ['remote', 'hybrid', 'onsite'];
export const EMPLOYER_SIZES = ['small', 'mid', 'large', 'enterprise'] as const;
export type EmployerSize = (typeof EMPLOYER_SIZES)[number];
export const SENIORITY_LEVELS = ['entry', 'mid', 'senior', 'lead', 'executive'] as const;
export type SeniorityLevel = (typeof SENIORITY_LEVELS)[number];

export const EMPLOYER_SIZE_LABELS: Record<EmployerSize, string> = {
  small: 'Smaller employer (under 200 people)',
  mid: 'Mid-sized employer (200 to 999 people)',
  large: 'Large employer (1,000 to 9,999 people)',
  enterprise: 'Very large employer (10,000 or more people)',
};

/**
 * One saved search. `dealBreakers` names the fields that must be met; `preferences` names the fields that only
 * rank results. A field can be in one list only, so the person always knows which limits are hard.
 */
export interface SavedSearchFilters {
  id: string;
  name: string;
  /** The original plain-language request, kept so the person can re-read or re-parse it. */
  rawRequest?: string;
  titles: string[];
  responsibilities: string[];
  minimumPay?: number;
  payCurrency?: string;
  locations: string[];
  remoteStates: string[];
  workArrangements: WorkArrangement[];
  hybridLocations: string[];
  commutingDistanceMiles?: number;
  commutingLocations: string[];
  seniority: SeniorityLevel[];
  employerSizes: EmployerSize[];
  industries: string[];
  exclusions: string[];
  postingAgeDays?: number;
  preferDirectEmployers: boolean;
  dealBreakers: FilterField[];
  preferences: FilterField[];
  createdAt: number;
  updatedAt: number;
}

/** What the person typed for a saved search, or an edit to the fields above. */
export type SavedSearchPatch = Partial<Omit<SavedSearchFilters, 'id' | 'createdAt' | 'updatedAt'>>;

export interface FilterUnknown {
  field: FilterField;
  message: string;
}

export interface PayInfo {
  min?: number;
  max?: number;
  currency?: string;
  period?: 'year' | 'hour' | 'unknown';
  raw?: string;
}

export type PostingStatus = 'unverified' | 'verified-open' | 'closed' | 'withdrawn' | 'previously-submitted';

export type ApplicationChannel = 'employer-portal' | 'authorized-portal' | 'third-party-board' | 'unknown';

export interface OpeningSourceRef {
  sourceId?: string;
  sourceLabel?: string;
  url: string;
  canonicalUrl: string;
  foundAt: number;
  checkedAt?: number;
  snippet?: string;
}

export interface RankingReason {
  kind: 'match' | 'gap' | 'uncertain' | 'excluded' | 'direct-link' | 'preference';
  detail: string;
}

export interface RankingResult {
  score: number;
  matched: string[];
  gaps: string[];
  uncertain: string[];
  reasons: RankingReason[];
  directLink?: string;
  excluded: boolean;
}

/** A posting as found by search, before it has been checked on the employer or portal page. */
export interface OpeningCandidate {
  employer: string;
  title: string;
  url: string;
  sourceUrl?: string;
  sourceId?: string;
  requisitionId?: string;
  location?: string;
  pay?: PayInfo;
  postingSnapshot?: string;
  snippet?: string;
  foundAt: number;
  datePosted?: number;
  applicationUrl?: string;
  reopenedForReview?: boolean;
}

/** A posting after verification, with its sources, status, pay, snapshot and application link. */
export interface VerifiedOpening {
  id: string;
  employer: string;
  title: string;
  requisitionId?: string;
  applicationUrl?: string;
  canonicalApplicationUrl?: string;
  sources: OpeningSourceRef[];
  status: PostingStatus;
  statusReason?: string;
  skip: boolean;
  reopenedForReview: boolean;
  channel: ApplicationChannel;
  location?: string;
  remoteEligibleStates: string[];
  pay?: PayInfo;
  payUnknown: boolean;
  locationRestrictionUnknown: boolean;
  postingSnapshot: string;
  snapshotSource: 'posting-page' | 'search-snippet' | 'none';
  dateChecked?: number;
  datePosted?: number;
  requirements?: string[];
  niceToHave?: string[];
  fuzzyMatch?: boolean;
  reviewNote?: string;
  ranking?: RankingResult;
}

export interface WebSearchHit {
  title: string;
  snippet: string;
  url?: string;
  publishedAt?: string;
}

export type SearchQueryKind = 'title' | 'domain' | 'location' | 'responsibility';

export interface SearchQuery {
  id: string;
  text: string;
  kind: SearchQueryKind;
  title?: string;
  domain?: string;
  location?: string;
  sourceId?: string;
}

export interface SearchProviderAdapter {
  id: string;
  label: string;
  /** Runs one query on this provider. Must reject on failure. */
  search: (query: string) => Promise<WebSearchHit[]>;
}

export interface SearchProviderUsed {
  id: string;
  label: string;
  mode: 'google' | 'configured' | 'fallback' | 'browser-link';
}

export interface SearchQueryResult {
  query: SearchQuery;
  providerId: string;
  searchedAt: number;
  hits: WebSearchHit[];
  error?: string;
}

export interface SavedSearchRun {
  filtersId: string;
  ranAt: number;
  queries: SearchQueryResult[];
  browserLinks: Array<{ query: SearchQuery; url: string }>;
  providerUsed: SearchProviderUsed;
  status: 'ok' | 'partial' | 'browser-fallback';
  liveExecution: 'live' | 'unverified';
  notes: string[];
}

/** The saved record for one genuine job opening, built from a verified posting. */
export interface OpeningRecord {
  id: string;
  company: string;
  title: string;
  posting: string;
  link?: string;
  applicationUrl?: string;
  requisitionId?: string;
  status: PostingStatus;
  channel: ApplicationChannel;
  location?: string;
  pay?: PayInfo;
  payUnknown: boolean;
  locationRestrictionUnknown: boolean;
  sources: OpeningSourceRef[];
  dateChecked?: number;
  datePosted?: number;
  stage: 'saved';
  notes: string;
  createdAt: number;
  updatedAt: number;
}

export type FactKind = 'employer-claim' | 'third-party-report' | 'inferred';

export type ResearchTopic =
  | 'services' | 'business-model' | 'department' | 'values' | 'recent-development'
  | 'industry-challenge' | 'financial' | 'other';

export interface ResearchSource {
  url: string;
  title?: string;
  retrievedAt: number;
  kind: 'official' | 'careers' | 'third-party' | 'financial';
  snippet?: string;
}

export interface ResearchFact {
  id: string;
  topic: ResearchTopic;
  text: string;
  kind: FactKind;
  sourceUrl?: string;
  sourceTitle?: string;
  retrievedAt: number;
  /** The exact supporting passage from the page. Empty only for an inferred item. */
  passage: string;
  inferenceNote?: string;
}

export interface EmployerPriority {
  priority: string;
  sourceUrls: string[];
  supportingPassage: string;
  candidateExperience?: string;
  experiencePrompt?: string;
}

export interface EmployerIdentity {
  verified: boolean;
  confidence: 'verified' | 'unresolved' | 'mismatch';
  notes: string[];
  evidenceUrls: string[];
}

export interface EmployerBrief {
  employer: string;
  title: string;
  identity: EmployerIdentity;
  facts: ResearchFact[];
  priorities: EmployerPriority[];
  unknowns: string[];
  sources: ResearchSource[];
  researchFailed: boolean;
  liveExecution: 'live' | 'unverified';
  generatedAt: number;
  searchQueries: Array<{ text: string; at: number; sourceId: string }>;
}

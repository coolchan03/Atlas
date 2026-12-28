/** Shared input and dependency types for employer research (audit handoff Part 2, section 2). */
import type { WebSearchHit } from './searchTypes';

export interface ResearchQuerySpec {
  id: string;
  text: string;
  purpose: 'official-site' | 'careers' | 'services' | 'business-model' | 'department' | 'values' | 'recent' | 'industry' | 'financial' | 'interview';
}

export interface FetchedPage {
  url: string;
  title?: string;
  text: string;
  /** Structured identity hints when the page has them. Free text is used when they are absent. */
  employerName?: string;
  locations?: string[];
  publishedAt?: string;
}

export interface EmployerResearchInput {
  employer: string;
  title: string;
  location?: string;
  postingText?: string;
  postingUrl?: string;
  officialDomain?: string;
  responsibilities?: string[];
  /** Confirmed experiences supplied by the person, if any. Never invented by this module. */
  candidateExperiences?: string[];
  /** Private text used only to prove queries stay clean. */
  privateTexts?: string[];
}

export interface EmployerResearchDeps {
  search: (query: string) => Promise<WebSearchHit[]>;
  fetchPage: (url: string) => Promise<FetchedPage>;
  now?: () => number;
  /** True only when real search and pages ran. Fixtures stay 'unverified'. */
  live?: boolean;
  maxPages?: number;
  searchSourceId?: string;
}

/**
 * Runtime adapters for the job assistant. The UI and chat tool use the configured web search and page reader
 * when they are ready, and tests can inject deterministic fakes with `setJobAssistantDeps`. No live adapter
 * ever submits an application; an application submission adapter must be supplied explicitly.
 */
import type { LeadVerificationDeps, OpeningCandidate, PostingCheckResult } from './assistant/leads';
import type { FetchedPage } from './assistant/researchTypes';
import type { SearchProviderAdapter, WebSearchHit } from './assistant/searchTypes';
import type { SubmissionAdapter } from './assistant/submissionTypes';
import type { PageSnapshot } from '../services/browser/pageSnapshot';
import { openExternalUrl, type ExternalLinkResult } from '../services/externalLink';

/** The small part of the in-app browser the auto-fill step needs. Tests can inject a fake page. */
export interface BrowserApplyAdapter {
  open(url: string): Promise<PageSnapshot>;
  read(): Promise<PageSnapshot>;
  type(input: { id: number; text: string }): Promise<string>;
  /** Optional: press a button only when the caller's permission check allows it. */
  click?(id: number, allow: () => boolean): Promise<string>;
}

export interface JobAssistantDeps {
  /** A search provider. Undefined keeps searches as Google browser links. */
  search?: SearchProviderAdapter;
  /** Checks one posting page. Undefined leaves leads unverified. */
  checkPosting?: LeadVerificationDeps['checkPosting'];
  /** Reads one employer page for the research brief. Undefined leaves research on verified posting details. */
  fetchPage?: (url: string) => Promise<FetchedPage>;
  now?: () => number;
  /** True only when real providers run. Local fixtures stay unverified. */
  live?: boolean;
  /** A site adapter. Absent by default: Atlantis never submits an application by itself. */
  submission?: SubmissionAdapter;
  /** Browser adapter for filling forms in the in-app browser. Absent in tests uses the real browser when available. */
  browserApply?: BrowserApplyAdapter;
  openExternal?: (url: string) => Promise<ExternalLinkResult>;
}

let injected: JobAssistantDeps | null = null;
let cachedLive: JobAssistantDeps | null = null;

/** Tests and hosts can supply deterministic adapters. Pass null to use the live adapters again. */
export function setJobAssistantDeps(deps: JobAssistantDeps | null): void {
  injected = deps;
}

export function getJobAssistantDeps(): JobAssistantDeps {
  if (injected) return injected;
  if (!cachedLive) cachedLive = liveDeps();
  return cachedLive;
}

function liveSearchAdapter(): SearchProviderAdapter {
  return {
    id: 'configured-web-search',
    label: 'Configured web search',
    search: async (query: string): Promise<WebSearchHit[]> => {
      const { searchWeb } = require('../services/tools/webSearchProviders');
      const { braveSearch } = require('../services/tools/braveSearch');
      const response = await searchWeb(query, braveSearch);
      return (response.results ?? []).map((item: { title?: string; snippet?: string; url?: string }) => ({
        title: item.title ?? item.url ?? 'Search result',
        snippet: item.snippet ?? '',
        ...(item.url ? { url: item.url } : {}),
      }));
    },
  };
}

function statusFromPageText(text: string): PostingCheckResult['status'] {
  const lower = text.toLowerCase();
  if (/no longer accepting applications|position (?:has been|is) filled|posting (?:is )?closed|job (?:is )?closed|no longer available/.test(lower)) return 'closed';
  if (/\bwithdrawn\b|\bcancelled\b|\bcanceled\b/.test(lower)) return 'withdrawn';
  // A fetched page alone does not prove the position is open; the person or a site adapter confirms it.
  return 'unknown';
}

function liveCheckPosting(): NonNullable<LeadVerificationDeps['checkPosting']> {
  return async (candidate: OpeningCandidate): Promise<PostingCheckResult> => {
    const { readPageForTool } = require('../services/tools/webPageReader');
    const text = await readPageForTool(candidate.url, 12000);
    return {
      status: statusFromPageText(text),
      finalUrl: candidate.url,
      postingText: String(text ?? '').slice(0, 20000),
      checkedAt: Date.now(),
    };
  };
}

function liveFetchPage(): (url: string) => Promise<FetchedPage> {
  return async (url: string): Promise<FetchedPage> => {
    const { readPageForTool } = require('../services/tools/webPageReader');
    const text = await readPageForTool(url, 9000);
    return { url, text: String(text ?? '') };
  };
}

/** Uses the real in-app browser. The fill step never sends a form unless the caller passes an explicit allow check. */
export function liveBrowserApplyAdapter(): BrowserApplyAdapter {
  const service = () => {
    const { browserService, normalizeBrowseUrl } = require('../services/browser/browserService') as typeof import('../services/browser/browserService');
    return { browserService, normalizeBrowseUrl };
  };
  return {
    open: async (url: string) => {
      const { navigationRef } = require('../utils/navigationRef') as typeof import('../utils/navigationRef');
      const { browserService, normalizeBrowseUrl } = service();
      return browserService.open(normalizeBrowseUrl(url), (next: string) => {
        if (!navigationRef.isReady()) throw new Error('Atlantis cannot open the browser right now. Open Atlantis and try again.');
        navigationRef.navigate('Browser', { url: next });
      });
    },
    read: async () => service().browserService.read(),
    type: async ({ id, text }) => {
      const result = await service().browserService.type({ id, text, submit: false }, async () => 'deny');
      // Handoff, password or failure messages are returned as text; do not count them as a filled field.
      if (!/^Typed into\b/i.test(result)) throw new Error(result);
      return result;
    },
    click: async (id, allow) => service().browserService.click(id, async () => (allow() ? 'once' : 'deny')),
  };
}

function liveDeps(): JobAssistantDeps {
  return {
    search: liveSearchAdapter(),
    checkPosting: liveCheckPosting(),
    fetchPage: liveFetchPage(),
    live: true,
    browserApply: liveBrowserApplyAdapter(),
    openExternal: openExternalUrl,
  };
}

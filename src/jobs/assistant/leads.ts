/**
 * Lead verification, deduplication, submission duplicate checks, ranking and deal-breaker checks
 * (audit handoff Part 2, section 1). This file is the public entry point; the helpers live in the
 * search* modules kept beside it.
 */
export { candidatesFromSearchRun, normalizePay, openingId, openingKey } from './searchLeadsCore';
export { dedupeOpenings, type DedupeMerge, type DedupeResult, type FuzzyMatch } from './searchDedupe';
export { extractRequirements, rankOpening, rankOpenings, type CandidateProfile } from './searchRanking';
export { applyDealBreakers, dealBreakerCheck, type DealBreakerResult } from './searchDealBreakers';
export {
  findPreviousSubmission, isConfirmedOpen, openingToJobRecord, verifyLeads, verifyOpening,
  type LeadVerificationDeps, type PostingCheckResult, type PostingLink, type SubmissionRecord, type VerifyLeadsResult,
} from './searchVerify';
export { channelForUrl, isDirectChannel, normalizeEmployer, normalizeTitle } from './sources';
export type {
  ApplicationChannel, OpeningCandidate, OpeningRecord, OpeningSourceRef, PayInfo, PostingStatus, RankingReason,
  RankingResult, SavedSearchFilters, SavedSearchRun, VerifiedOpening,
} from './searchTypes';

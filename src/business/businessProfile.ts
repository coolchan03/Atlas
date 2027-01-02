/**
 * The saved Business Profile: one editable source of truth for a Business project.
 * Business quick starts, project chats and the business tools read it so the owner sets their
 * audience, offers, claims and brand voice once. Missing facts are asked for, never invented.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { registerProjectCleaner } from '../stores/storeRefs';

export interface BusinessProfile {
  businessName: string;
  serviceArea: string;
  website: string;
  services: string[];
  idealClients: string[];
  clientNeeds: string[];
  buyingSignals: string[];
  exclusions: string[];
  disqualifiers: string[];
  offers: string[];
  pricingBoundaries: string;
  capacity: string;
  canClaim: string;
  cannotClaim: string;
  brandVoice: string;
  tone: string;
  readingLevel: string;
  vocabulary: string;
  visualDirection: string;
  approvedCopy: string[];
  platforms: string[];
  goals: string[];
  timezone: string;
  postingCapacity: string;
  analyticsNotes: string;
  leadSources: string[];
  contactRules: string[];
  approvalActions: string[];
  /** When the owner last saved it. */
  updatedAt?: number;
}

export const EMPTY_BUSINESS_PROFILE: BusinessProfile = Object.freeze({
  businessName: '', serviceArea: '', website: '', services: [], idealClients: [], clientNeeds: [],
  buyingSignals: [], exclusions: [], disqualifiers: [], offers: [], pricingBoundaries: '', capacity: '',
  canClaim: '', cannotClaim: '', brandVoice: '', tone: '', readingLevel: '', vocabulary: '', visualDirection: '',
  approvedCopy: [], platforms: [], goals: [], timezone: '', postingCapacity: '', analyticsNotes: '',
  leadSources: [], contactRules: [], approvalActions: [],
});

const LIST_KEYS = [
  'services', 'idealClients', 'clientNeeds', 'buyingSignals', 'exclusions', 'disqualifiers', 'offers',
  'approvedCopy', 'platforms', 'goals', 'leadSources', 'contactRules', 'approvalActions',
] as const;
const TEXT_KEYS = [
  'businessName', 'serviceArea', 'website', 'pricingBoundaries', 'capacity', 'canClaim', 'cannotClaim',
  'brandVoice', 'tone', 'readingLevel', 'vocabulary', 'visualDirection', 'timezone', 'postingCapacity',
  'analyticsNotes',
] as const;

/** Splits text typed as one item per line, or comma separated, into clean list items. */
export function splitProfileList(value: string | readonly string[] | undefined): string[] {
  if (Array.isArray(value)) return value.map((item) => String(item ?? '').trim()).filter(Boolean);
  return String(value ?? '').split(/[\n,;]+/).map((item) => item.trim()).filter(Boolean);
}

/** Joins list items for a text box: one item per line. */
export const joinProfileList = (items: readonly string[] | undefined): string => (items ?? []).join('\n');

/** Trims every field and removes empty list items; missing fields take their empty value. */
export function sanitizeBusinessProfile(input: Partial<BusinessProfile> | undefined): BusinessProfile {
  const source = input ?? {};
  const out: BusinessProfile = { ...EMPTY_BUSINESS_PROFILE, services: [], idealClients: [], clientNeeds: [], buyingSignals: [], exclusions: [], disqualifiers: [], offers: [], approvedCopy: [], platforms: [], goals: [], leadSources: [], contactRules: [], approvalActions: [] };
  for (const key of TEXT_KEYS) out[key] = typeof source[key] === 'string' ? String(source[key]).trim().slice(0, 4000) : '';
  for (const key of LIST_KEYS) out[key] = splitProfileList(source[key] as string | readonly string[] | undefined).map((item) => item.slice(0, 500)).slice(0, 100);
  if (Number.isFinite(source.updatedAt)) out.updatedAt = source.updatedAt;
  return out;
}

/** True for a zone name the device knows, such as Europe/London. */
export function isTimeZone(zone: string): boolean {
  try { new Intl.DateTimeFormat('en-US', { timeZone: zone }); return true; } catch { return false; }
}

/** The facts a person types; `updatedAt` is stamped by the app. */
export type ProfileFieldKey = Exclude<keyof BusinessProfile, 'updatedAt'>;

interface BusinessProfilesState {
  byProject: Record<string, BusinessProfile>;
  saveProfile: (projectId: string, profile: BusinessProfile) => void;
  updateProfile: (projectId: string, patch: Partial<BusinessProfile>) => void;
  clearProfile: (projectId: string) => void;
}

export const useBusinessProfiles = create<BusinessProfilesState>()(persist((set, get) => ({
  byProject: {},
  saveProfile: (projectId, profile) => {
    if (!projectId) return;
    set((s) => ({ byProject: { ...s.byProject, [projectId]: { ...sanitizeBusinessProfile(profile), updatedAt: Date.now() } } }));
  },
  updateProfile: (projectId, patch) => {
    if (!projectId) return;
    const current = get().byProject[projectId] ?? EMPTY_BUSINESS_PROFILE;
    set((s) => ({ byProject: { ...s.byProject, [projectId]: { ...sanitizeBusinessProfile({ ...current, ...patch }), updatedAt: Date.now() } } }));
  },
  clearProfile: (projectId) => {
    if (!projectId) return;
    set((s) => {
      const next = { ...s.byProject };
      delete next[projectId];
      return { byProject: next };
    });
  },
}), {
  name: 'atlas-business-profiles',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ byProject: s.byProject }),
}));

registerProjectCleaner('business-profile', (projectId) => useBusinessProfiles.getState().clearProfile(projectId));

/** The saved profile for a project, or an empty profile. Never returns undefined. */
export function getBusinessProfile(projectId?: string): BusinessProfile {
  if (!projectId) return EMPTY_BUSINESS_PROFILE;
  const saved = useBusinessProfiles.getState().byProject[projectId];
  return saved ? sanitizeBusinessProfile(saved) : EMPTY_BUSINESS_PROFILE;
}

/** React hook for the profile of one project. */
export function useBusinessProfile(projectId?: string): BusinessProfile {
  const saved = useBusinessProfiles((s) => (projectId ? s.byProject[projectId] : undefined));
  return saved ?? EMPTY_BUSINESS_PROFILE;
}

const FIELD_LABELS: Array<[ProfileFieldKey, string]> = [
  ['businessName', 'Business name'], ['serviceArea', 'Service area'], ['services', 'Approved services'],
  ['idealClients', 'Ideal client segments'], ['offers', 'Offers'], ['pricingBoundaries', 'Pricing boundaries'],
  ['canClaim', 'Claims allowed'], ['cannotClaim', 'Claims not allowed'], ['brandVoice', 'Brand voice'],
  ['tone', 'Tone'], ['visualDirection', 'Visual direction'], ['platforms', 'Platforms'],
  ['goals', 'Goals'], ['timezone', 'Time zone'], ['leadSources', 'Lead sources'], ['contactRules', 'Contact rules'],
];

const hasValue = (value: string | string[] | undefined): boolean => (Array.isArray(value) ? value.length > 0 : !!String(value ?? '').trim());

/** Friendly labels of the profile facts that are not saved yet. */
export function missingProfileFields(profile: BusinessProfile): string[] {
  return FIELD_LABELS.filter(([key]) => !hasValue(profile[key])).map(([, label]) => label);
}

const bullets = (items: readonly string[]): string => items.join('; ');

/**
 * A compact prompt block built only from saved facts. It tells the model to ask only for missing or
 * conflicting facts and never to invent history, outcomes, pricing, credentials, statistics,
 * testimonials or service claims.
 */
export function profileGuidance(profile: BusinessProfile): string {
  const p = sanitizeBusinessProfile(profile);
  const lines: string[] = ['BUSINESS PROFILE (saved source of truth for this Business project):'];
  const add = (label: string, value: string | string[]) => {
    if (hasValue(value)) lines.push(`- ${label}: ${Array.isArray(value) ? bullets(value) : value}`);
  };
  add('Business name', p.businessName);
  add('Service area', p.serviceArea);
  add('Website', p.website);
  add('Approved services', p.services);
  add('Ideal client segments', p.idealClients);
  add('Client needs', p.clientNeeds);
  add('Buying signals', p.buyingSignals);
  add('Exclusions (do not target)', p.exclusions);
  add('Disqualifiers', p.disqualifiers);
  add('Offers', p.offers);
  add('Pricing boundaries', p.pricingBoundaries);
  add('Capacity', p.capacity);
  add('Claims allowed', p.canClaim);
  add('Claims not allowed (never make these)', p.cannotClaim);
  add('Brand voice', p.brandVoice);
  add('Tone', p.tone);
  add('Reading level', p.readingLevel);
  add('Vocabulary', p.vocabulary);
  add('Visual direction', p.visualDirection);
  add('Approved copy examples', p.approvedCopy);
  add('Platforms / accounts', p.platforms);
  add('Goals', p.goals);
  add('Time zone', p.timezone);
  add('Posting capacity', p.postingCapacity);
  add('Account analytics the owner provided', p.analyticsNotes);
  add('Lead sources permitted', p.leadSources);
  add('Contact rules', p.contactRules);
  add('Actions that require explicit approval', p.approvalActions);
  const missing = missingProfileFields(p);
  if (missing.length) lines.push(`Not saved yet (ask only if it matters for the task): ${missing.join(', ')}.`);
  lines.push(
    'Rules: Use these saved facts automatically. Ask only for missing or conflicting information. Never fabricate business history, client outcomes, pricing, credentials, statistics, testimonials, or service claims. Actions that require explicit approval stay unsent until the owner approves them.',
  );
  return lines.join('\n');
}

/** Local draft for the Resume Roast intake (audit F16): restored after leaving and returning to the setup screen. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CREDIBILITY_LABELS, emptyResumeRoastIntake, type LaborMarketEvidence, type ResumeRoastIntake, type SourceCredibility } from './resumeRoast';

export const RESUME_ROAST_DRAFT_KEY = 'atlas-resume-roast-draft-v1';

const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const evidence = (value: unknown): LaborMarketEvidence | null => {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const credibility = typeof raw.credibility === 'string' && raw.credibility in CREDIBILITY_LABELS ? raw.credibility as SourceCredibility : 'unknown';
  return { source: text(raw.source), url: text(raw.url), date: text(raw.date), credibility, note: text(raw.note) };
};

/** Converts stored JSON into a valid draft without trusting its shape. Pure. */
export function parseResumeRoastDraft(raw: unknown): ResumeRoastIntake | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  const base = emptyResumeRoastIntake();
  const laborMarket = Array.isArray(data.laborMarket)
    ? data.laborMarket.map(evidence).filter((entry): entry is LaborMarketEvidence => entry !== null)
    : [];
  return {
    ...base,
    resumeId: text(data.resumeId),
    coverLetterJobId: text(data.coverLetterJobId),
    posting: text(data.posting),
    employerUrl: text(data.employerUrl),
    roleLevel: text(data.roleLevel),
    location: text(data.location),
    industry: text(data.industry),
    pay: text(data.pay),
    useProfile: data.useProfile === true,
    laborMarket,
  };
}

export async function loadResumeRoastDraft(): Promise<ResumeRoastIntake | null> {
  try {
    const raw = await AsyncStorage.getItem(RESUME_ROAST_DRAFT_KEY);
    if (!raw) return null;
    return parseResumeRoastDraft(JSON.parse(raw));
  } catch { return null; }
}

export async function saveResumeRoastDraft(draft: ResumeRoastIntake): Promise<void> {
  await AsyncStorage.setItem(RESUME_ROAST_DRAFT_KEY, JSON.stringify(draft));
}

export async function clearResumeRoastDraft(): Promise<void> {
  await AsyncStorage.removeItem(RESUME_ROAST_DRAFT_KEY);
}

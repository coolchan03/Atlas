/**
 * Confirmed inputs for job search and application planning: profile facts from About me and the chosen
 * resume only, the candidate ranking profile, and mappings from an employer research brief.
 */
import type { AboutMe } from '../../stores/aboutMeStore';
import type { SavedSearchFilters, EmployerBrief } from './searchTypes';
import { extractKnownFacts, isShareableExperience, type ExperienceEntry } from './experiences';
import type { CandidateProfile } from './leads';
import type { ApplicationProfile } from './applicationPlan';
import type { EmployerResearchForAnswer, ResearchFactForAnswer } from './behavioral';
import type { EmployerResearchSnapshot } from './interview';
import { briefMarkdown } from './researchBrief';

const clean = (value: string | undefined): string => String(value ?? '').replace(/\s+/g, ' ').trim();
const uniq = (items: string[]): string[] => Array.from(new Set(items.map(clean).filter(Boolean)));

function money(minimumPay: string | undefined): { min: string } | undefined {
  const match = /(\d[\d,]*(?:\.\d+)?)/.exec(String(minimumPay ?? ''));
  if (!match) return undefined;
  const amount = Number(match[1].replace(/,/g, ''));
  return Number.isFinite(amount) && amount > 0 ? { min: `$${amount.toLocaleString('en-US')}` } : undefined;
}

/** Builds the confirmed application profile from About me and the chosen resume text only. */
export function buildApplicationProfile(input: { about: AboutMe; resumeText: string; minimumPay?: string }): ApplicationProfile {
  const text = String(input.resumeText ?? '');
  const facts = extractKnownFacts(text, [input.about.work, input.about.notes].filter(Boolean).join('\n'));
  const email = /[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.exec(text)?.[0];
  const phone = /(?:\+?\d[\d ()-]{7,}\d)/.exec(text)?.[0]?.trim();
  const approvedSalaryRange = money(input.minimumPay);
  return {
    name: clean(input.about.name) || undefined,
    email: email ?? undefined,
    phone: phone ?? undefined,
    skills: uniq(facts.filter((fact) => fact.kind === 'skill').map((fact) => fact.value.toLowerCase())).map((value) => {
      const fact = facts.find((item) => item.kind === 'skill' && item.value.toLowerCase() === value);
      return { name: fact?.value ?? value, documented: true, source: fact?.source === 'profile' ? 'profile' : 'resume' };
    }),
    // A resume mention is a claim to confirm, never an inferred credential.
    certifications: uniq(facts.filter((fact) => fact.kind === 'certification').map((fact) => fact.value.toLowerCase())).map((value) => {
      const fact = facts.find((item) => item.kind === 'certification' && item.value.toLowerCase() === value);
      return { name: fact?.value ?? value, verified: false, source: fact?.source === 'profile' ? 'profile' : 'resume' };
    }),
    ...(approvedSalaryRange ? { approvedSalaryRange } : {}),
  };
}

/** Candidate profile for ranking: only confirmed skills/credentials from the resume/profile and library. */
export function buildCandidateProfile(input: {
  filters: SavedSearchFilters;
  experiences: ExperienceEntry[];
  resumeText: string;
  profileText?: string;
}): CandidateProfile {
  const facts = extractKnownFacts(input.resumeText, input.profileText ?? '');
  const qualifications = uniq(facts.filter((fact) => fact.kind === 'skill' || fact.kind === 'certification').map((fact) => fact.value));
  for (const entry of input.experiences) {
    if (!isShareableExperience(entry)) continue;
    for (const number of entry.confirmedNumbers) qualifications.push(number);
  }
  return {
    qualifications: uniq(qualifications),
    preferredLocations: uniq([...input.filters.locations, ...input.filters.hybridLocations]),
    remoteStates: input.filters.remoteStates,
    ...(input.filters.minimumPay !== undefined ? { minimumPay: input.filters.minimumPay } : {}),
    preferDirectEmployers: input.filters.preferDirectEmployers,
    exclusions: input.filters.exclusions,
  };
}

const factKindForAnswer = (kind: EmployerBrief['facts'][number]['kind']): ResearchFactForAnswer['kind'] =>
  (kind === 'employer-claim' ? 'employer_claim' : kind === 'third-party-report' ? 'third_party' : 'inferred');

/** Maps an employer brief to the research shape behavioral answers and application fields read. */
export function briefToAnswerResearch(brief: EmployerBrief | undefined): EmployerResearchForAnswer | undefined {
  if (!brief) return undefined;
  return {
    verifiedIdentity: brief.identity.verified,
    unknown: brief.unknowns,
    priorities: brief.priorities.map((priority) => ({
      priority: priority.priority,
      candidateExperience: priority.candidateExperience,
      sources: priority.sourceUrls.map((url) => ({ url })),
    })),
    facts: brief.facts.map((fact) => ({
      claim: fact.text,
      kind: factKindForAnswer(fact.kind),
      ...(fact.sourceUrl ? { url: fact.sourceUrl } : {}),
      date: new Date(fact.retrievedAt).toISOString().slice(0, 10),
      ...(fact.passage ? { passage: fact.passage } : {}),
    })),
  };
}

/** Maps an employer brief to the research snapshot stored with interview preparation. */
export function briefToResearchSnapshot(brief: EmployerBrief): EmployerResearchSnapshot {
  return {
    researchedAt: brief.generatedAt || Date.now(),
    brief: briefMarkdown(brief),
    facts: brief.facts.map((fact) => ({
      claim: fact.text,
      kind: factKindForAnswer(fact.kind),
      ...(fact.sourceUrl ? { url: fact.sourceUrl } : {}),
      date: new Date(fact.retrievedAt).toISOString().slice(0, 10),
      ...(fact.passage ? { passage: fact.passage } : {}),
    })),
    priorities: brief.priorities.map((priority) => ({
      priority: priority.priority,
      sources: priority.sourceUrls.map((url) => ({ url })),
    })),
    unknown: brief.unknowns,
    verifiedIdentity: brief.identity.verified,
  };
}

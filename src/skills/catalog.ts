/**
 * One catalog for the curated built-in skills and the bundled skill packs.
 *
 * The curated library is small and is always available. The 14 bundled packs hold about 20 MB of JSON, so
 * packs.ts is required lazily: a lookup that finds a curated skill, or a chat whose agent only names curated
 * skills, never loads the pack data. Opening the pack browser, searching the agent picker, or resolving an
 * assigned pack skill loads the packs once and keeps the index for the rest of the session.
 *
 * Names are unique in the catalog. The curated skill wins when a pack skill has the same name.
 */
import type { ParsedSkill } from './parseSkill';
import { SKILL_LIBRARY } from './library';

export interface BundledPackInfo {
  id: string;
  title: string;
  description: string;
  license: string;
  source: string;
}

/** The bundled packs, in the order shown in the app. Licenses and sources match src/skills/packs.ts. */
export const BUNDLED_PACKS: readonly BundledPackInfo[] = [
  { id: 'lead-finder', title: 'Lead Finder', description: 'Find and rank sales leads', license: 'MIT', source: 'alexgodlewski/ai-skills' },
  { id: 'social', title: 'Social media', description: 'Plan, write and improve social media content', license: 'MIT', source: 'social-media-skills/skills' },
  { id: 'sellbird', title: 'Sellbird', description: 'Sales outreach playbooks and prompts', license: 'AGPL-3.0', source: 'ethanplusai/sellbird' },
  { id: 'easel', title: 'Easel design', description: 'Design, image and content workflows', license: 'Apache-2.0', source: 'ZJU-REAL/Easel' },
  { id: 'socialcrawl', title: 'SocialCrawl', description: 'Collect public social and research data', license: 'MIT', source: 'socialcrawl/skills' },
  { id: 'benai', title: 'BenAI growth', description: 'Marketing, ads and growth playbooks', license: 'MIT', source: 'BenAIOS/benai-skills' },
  { id: 'profilespider', title: 'ProfileSpider', description: 'Account research and prioritization', license: 'MIT', source: 'spiralcrew-ou/profilespider-agent-skills' },
  { id: 'tidyflow', title: 'Tidyflow', description: 'Accounting firm client work', license: 'MIT', source: 'tidyflowhq/accounting-firm-skills' },
  { id: 'cpa', title: 'CPA skills', description: 'Accounting and tax tasks', license: 'MIT', source: 'adoptai/cpa-skills' },
  { id: 'bookkeeping', title: 'Bookkeeping', description: 'Small-business bookkeeping tasks', license: 'MIT', source: 'Receiptor-AI/bookkeeping-skills' },
  { id: 'openaccountant', title: 'OpenAccountant', description: 'Business finance and analysis tasks', license: 'MIT', source: 'openaccountant/skills' },
  { id: 'financeskills', title: 'Finance skills', description: 'Audit, analysis and finance tasks', license: 'MIT', source: 'GAJETOso/financeskills' },
  { id: 'b2boutreach', title: 'B2B outreach', description: 'Plan business-to-business outreach', license: 'MIT', source: 'microsoft/cat-agent-skills' },
  { id: 'invoiceorganizer', title: 'Invoice organizer', description: 'Sort and organize invoices', license: 'MIT', source: 'CommandCodeAI/agent-skills' },
];

const PACK_BY_ID = new Map(BUNDLED_PACKS.map((pack) => [pack.id, pack] as const));

export interface CatalogEntry {
  skill: ParsedSkill;
  /** Set for skills that come from a bundled pack. */
  pack?: BundledPackInfo;
  curated: boolean;
}

export interface BundledPackGroup extends BundledPackInfo {
  /** Pack skills that are available in the catalog (curated duplicates are left out). */
  skills: ParsedSkill[];
  /** Pack skills hidden because a curated skill has the same name. */
  hidden: number;
  /** Raw number of skills in this pack file, before removing curated duplicates. */
  total: number;
}

export interface BundledPackSummary {
  packs: number;
  /** Raw skills in the pack files, including names that match a curated skill. */
  total: number;
  /** Pack skills available in the catalog. */
  available: number;
  /** Pack skills left out because a curated skill has the same name. */
  hidden: number;
}

type PackArrays = {
  'lead-finder': ParsedSkill[];
  social: ParsedSkill[];
  sellbird: ParsedSkill[];
  easel: ParsedSkill[];
  socialcrawl: ParsedSkill[];
  benai: ParsedSkill[];
  profilespider: ParsedSkill[];
  tidyflow: ParsedSkill[];
  cpa: ParsedSkill[];
  bookkeeping: ParsedSkill[];
  openaccountant: ParsedSkill[];
  financeskills: ParsedSkill[];
  b2boutreach: ParsedSkill[];
  invoiceorganizer: ParsedSkill[];
};

type PackModule = {
  LEAD_FINDER_SKILLS: ParsedSkill[];
  SOCIAL_SKILLS: ParsedSkill[];
  SELLBIRD_SKILLS: ParsedSkill[];
  EASEL_SKILLS: ParsedSkill[];
  SOCIALCRAWL_SKILLS: ParsedSkill[];
  BENAI_SKILLS: ParsedSkill[];
  PROFILESPIDER_SKILLS: ParsedSkill[];
  TIDYFLOW_SKILLS: ParsedSkill[];
  CPA_SKILLS: ParsedSkill[];
  BOOKKEEPING_SKILLS: ParsedSkill[];
  OPENACCOUNTANT_SKILLS: ParsedSkill[];
  FINANCESKILLS: ParsedSkill[];
  B2BOUTREACH_SKILLS: ParsedSkill[];
  INVOICEORGANIZER_SKILLS: ParsedSkill[];
};

const curatedEntries: CatalogEntry[] = SKILL_LIBRARY.map((skill) => ({ skill, curated: true }));
const curatedByName = new Map(curatedEntries.map((entry) => [entry.skill.name, entry] as const));
const curatedNames = new Set(curatedByName.keys());

let packEntries: CatalogEntry[] | null = null;
let packByName: Map<string, CatalogEntry> | null = null;
let packGroups: BundledPackGroup[] | null = null;
let packSummary: BundledPackSummary | null = null;
let catalogSkillsCache: ParsedSkill[] | null = null;

/** True after the bundled pack data has been loaded in this session. Used by tests and diagnostics. */
export function isPackCatalogLoaded(): boolean {
  return packEntries !== null;
}

function packArrays(mod: PackModule): PackArrays {
  return {
    'lead-finder': mod.LEAD_FINDER_SKILLS,
    social: mod.SOCIAL_SKILLS,
    sellbird: mod.SELLBIRD_SKILLS,
    easel: mod.EASEL_SKILLS,
    socialcrawl: mod.SOCIALCRAWL_SKILLS,
    benai: mod.BENAI_SKILLS,
    profilespider: mod.PROFILESPIDER_SKILLS,
    tidyflow: mod.TIDYFLOW_SKILLS,
    cpa: mod.CPA_SKILLS,
    bookkeeping: mod.BOOKKEEPING_SKILLS,
    openaccountant: mod.OPENACCOUNTANT_SKILLS,
    financeskills: mod.FINANCESKILLS,
    b2boutreach: mod.B2BOUTREACH_SKILLS,
    invoiceorganizer: mod.INVOICEORGANIZER_SKILLS,
  };
}

/** Loads the bundled pack data once, removes duplicate names (curated wins) and indexes it by name. */
function ensurePackCatalog(): CatalogEntry[] {
  if (packEntries) return packEntries;
  // Required lazily so curated-only paths never parse the 20 MB pack data.
  const mod = require('./packs') as PackModule;
  const arrays = packArrays(mod);
  const seen = new Set<string>(curatedNames);
  const entries: CatalogEntry[] = [];
  const groups: BundledPackGroup[] = [];
  let rawTotal = 0;
  for (const info of BUNDLED_PACKS) {
    const raw = arrays[info.id as keyof PackArrays] ?? [];
    rawTotal += raw.length;
    const skills: ParsedSkill[] = [];
    let hidden = 0;
    for (const skill of raw) {
      if (!skill || typeof skill.name !== 'string' || !skill.name.trim()) continue;
      if (seen.has(skill.name)) {
        hidden += 1;
        continue;
      }
      seen.add(skill.name);
      entries.push({ skill, pack: info, curated: false });
      skills.push(skill);
    }
    groups.push({ ...info, skills, hidden, total: raw.length });
  }
  packEntries = entries;
  packByName = new Map(entries.map((entry) => [entry.skill.name, entry] as const));
  packGroups = groups;
  packSummary = { packs: BUNDLED_PACKS.length, total: rawTotal, available: entries.length, hidden: rawTotal - entries.length };
  catalogSkillsCache = null;
  return entries;
}

/** Looks up a curated skill without loading pack data. */
export function findCuratedSkill(name: string): ParsedSkill | undefined {
  return curatedByName.get(String(name ?? '').trim())?.skill;
}

/** Curated skills first, then bundled pack skills; loads the pack index only when the name is not curated. */
export function findCatalogSkill(name: string): ParsedSkill | undefined {
  const key = String(name ?? '').trim();
  const curated = curatedByName.get(key);
  if (curated) return curated.skill;
  return ensurePackCatalogByName(key)?.skill;
}

function ensurePackCatalogByName(name: string): CatalogEntry | undefined {
  ensurePackCatalog();
  return packByName?.get(name);
}

/** The catalog entry (with pack metadata) for a skill name. */
export function catalogEntry(name: string): CatalogEntry | undefined {
  const key = String(name ?? '').trim();
  const curated = curatedByName.get(key);
  if (curated) return curated;
  return ensurePackCatalogByName(key);
}

/** Every catalog entry: 58 curated skills plus the available bundled pack skills. */
export function allCatalogEntries(): CatalogEntry[] {
  return [...curatedEntries, ...ensurePackCatalog()];
}

/** Every skill in the shared catalog. The array is cached after the first call. */
export function catalogSkills(): ParsedSkill[] {
  if (!catalogSkillsCache) catalogSkillsCache = allCatalogEntries().map((entry) => entry.skill);
  return catalogSkillsCache;
}

/** The 14 bundled packs with their available skills. */
export function bundledPackGroups(): BundledPackGroup[] {
  ensurePackCatalog();
  return packGroups ?? [];
}

/** Counts for the bundled pack browser: raw pack skills, available skills and curated duplicates. */
export function bundledPackSummary(): BundledPackSummary {
  ensurePackCatalog();
  return packSummary ?? { packs: BUNDLED_PACKS.length, total: 0, available: 0, hidden: 0 };
}

/** Pack title for a skill once the pack index is loaded. Never triggers the 20 MB load itself. */
export function packTitleForLoadedSkill(name: string): string | undefined {
  return packByName?.get(name)?.pack?.title;
}

/** The bundled pack a stored or catalog skill came from, without loading the pack index when the source is known. */
export function packInfoForSkill(skill: Pick<ParsedSkill, 'name' | 'source'>): BundledPackInfo | undefined {
  if (!skill || curatedNames.has(skill.name)) return undefined;
  const cached = packByName?.get(skill.name)?.pack;
  if (cached) return cached;
  const source = typeof skill.source === 'string' ? skill.source : '';
  if (!source) return undefined;
  return BUNDLED_PACKS.find((pack) => source === pack.source || source.startsWith(`${pack.source} (`));
}

/** True when the skill is a bundled pack skill (curated skills with the same name stay curated). */
export function isBundledPackSkill(skill: Pick<ParsedSkill, 'name' | 'source'>): boolean {
  return !!packInfoForSkill(skill);
}

/** Pack info by id. Pure metadata; does not load skill text. */
export function bundledPackById(id: string): BundledPackInfo | undefined {
  return PACK_BY_ID.get(id);
}

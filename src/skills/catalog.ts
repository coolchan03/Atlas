/**
 * One catalog for the curated built-in skills and the bundled skill packs.
 *
 * The curated library is small and is always available. The 15 bundled packs hold about 20 MB of JSON, so
 * packs.ts is required lazily: a lookup that finds a curated skill, or a chat whose agent only names curated
 * skills, never loads the pack data. Opening the pack browser, searching the agent picker, or resolving an
 * assigned pack skill loads the packs once and keeps the index for the rest of the session.
 *
 * Curated skills keep their plain names and win an unqualified lookup. A pack skill that shares a name with a
 * curated skill is still reachable under its pack-qualified id, "<packId>/<name>" (for example
 * "bookkeeping/bank-reconciliation"). Every pack skill can also be looked up with its qualified id.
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
  { id: 'hireyourmck', title: 'Consulting decks', description: 'Client slide decks with charts and a source workbook', license: 'MIT', source: 'brianlee0113/hire-your-mck' },
];

const PACK_BY_ID = new Map(BUNDLED_PACKS.map((pack) => [pack.id, pack] as const));

export interface CatalogEntry {
  skill: ParsedSkill;
  /** Set for skills that come from a bundled pack. */
  pack?: BundledPackInfo;
  curated: boolean;
  /** Canonical catalog id: the plain name, or "<packId>/<name>" for a pack skill that shares a curated name. */
  id: string;
}

export interface BundledPackGroup extends BundledPackInfo {
  /** Pack skills in catalog order. A skill that shares a curated name is listed as "<packId>/<name>". */
  skills: ParsedSkill[];
  /** Pack skills not reachable in the catalog. Every pack skill is reachable, so this is 0. */
  hidden: number;
  /** Raw number of skills in this pack file. */
  total: number;
}

export interface BundledPackSummary {
  packs: number;
  /** Raw skills in the pack files. */
  total: number;
  /** Pack skills reachable in the catalog, including shared names under their qualified pack id. */
  available: number;
  /** Pack skills not reachable (always 0 for the bundled packs). */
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
  hireyourmck: ParsedSkill[];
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
  HIREYOURMCK_SKILLS: ParsedSkill[];
};

/** The qualified catalog id of a pack skill, for example "bookkeeping/bank-reconciliation". Pure. */
export const packSkillId = (packId: string, name: string): string => `${packId}/${name}`;

/** Reads a qualified pack id ("packId/name", or the alias "packId:name"). Null when it is not a known pack id. */
export function parsePackSkillId(value: string): { packId: string; name: string } | null {
  const match = /^([a-z0-9-]+)[/:]([a-z0-9][a-z0-9-]*)$/i.exec(String(value ?? '').trim());
  if (!match) return null;
  const packId = match[1].toLowerCase();
  const name = match[2].toLowerCase();
  return PACK_BY_ID.has(packId) ? { packId, name } : null;
}

const curatedEntries: CatalogEntry[] = SKILL_LIBRARY.map((skill) => ({ skill, curated: true, id: skill.name }));
const curatedByName = new Map(curatedEntries.map((entry) => [entry.skill.name, entry] as const));
const curatedNames = new Set(curatedByName.keys());

/** Every reachable pack skill, keyed by its canonical catalog id (plain name, or packId/name when shared). */
let packEntries: CatalogEntry[] | null = null;
let packByCanonical: Map<string, CatalogEntry> | null = null;
/** Every pack skill keyed by "packId/<original name>", so either spelling finds the same chosen pack version. */
let packByQualified: Map<string, CatalogEntry> | null = null;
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
    hireyourmck: mod.HIREYOURMCK_SKILLS,
  };
}

/**
 * Loads the bundled pack data once and indexes every pack skill. Curated names stay taken, so a pack skill
 * with the same name gets its pack-qualified id and stays fully usable beside the curated skill.
 */
function ensurePackCatalog(): CatalogEntry[] {
  if (packEntries) return packEntries;
  // Required lazily so curated-only paths never parse the 20 MB pack data.
  const mod = require('./packs') as PackModule;
  const arrays = packArrays(mod);
  const usedIds = new Set<string>(curatedNames);
  const entries: CatalogEntry[] = [];
  const byCanonical = new Map<string, CatalogEntry>();
  const byQualified = new Map<string, CatalogEntry>();
  const groups: BundledPackGroup[] = [];
  let rawTotal = 0;
  for (const info of BUNDLED_PACKS) {
    const raw = arrays[info.id as keyof PackArrays] ?? [];
    rawTotal += raw.length;
    const skills: ParsedSkill[] = [];
    for (const skill of raw) {
      if (!skill || typeof skill.name !== 'string' || !skill.name.trim()) continue;
      const originalName = skill.name;
      const canonicalName = usedIds.has(originalName) ? packSkillId(info.id, originalName) : originalName;
      usedIds.add(canonicalName);
      // Pack data may omit userInvocable; the skill format means "invocable unless explicitly false".
      const baseSkill: ParsedSkill = skill.userInvocable === undefined ? { ...skill, userInvocable: true } : skill;
      const entrySkill = canonicalName === originalName ? baseSkill : { ...baseSkill, name: canonicalName };
      const entry: CatalogEntry = { skill: entrySkill, pack: info, curated: false, id: canonicalName };
      byQualified.set(packSkillId(info.id, originalName), entry);
      byCanonical.set(canonicalName, entry);
      entries.push(entry);
      skills.push(entrySkill);
    }
    groups.push({ ...info, skills, hidden: 0, total: raw.length });
  }
  packEntries = entries;
  packByCanonical = byCanonical;
  packByQualified = byQualified;
  packGroups = groups;
  packSummary = { packs: BUNDLED_PACKS.length, total: rawTotal, available: entries.length, hidden: rawTotal - entries.length };
  catalogSkillsCache = null;
  return entries;
}

/** Looks up a curated skill without loading pack data. */
export function findCuratedSkill(name: string): ParsedSkill | undefined {
  return curatedByName.get(String(name ?? '').trim())?.skill;
}

/** Curated skills first for a plain name, then bundle pack skills; a qualified "packId/name" always picks the pack version. */
export function findCatalogSkill(name: string): ParsedSkill | undefined {
  const key = String(name ?? '').trim();
  if (!key) return undefined;
  const qualified = parsePackSkillId(key);
  if (qualified) {
    ensurePackCatalog();
    return packByQualified?.get(packSkillId(qualified.packId, qualified.name))?.skill;
  }
  const curated = curatedByName.get(key) ?? curatedByName.get(key.toLowerCase());
  if (curated) return curated.skill;
  ensurePackCatalog();
  return (packByCanonical?.get(key) ?? packByCanonical?.get(key.toLowerCase()))?.skill;
}

/** The catalog entry (with pack metadata) for a skill name or a qualified pack id. */
export function catalogEntry(name: string): CatalogEntry | undefined {
  const key = String(name ?? '').trim();
  if (!key) return undefined;
  const qualified = parsePackSkillId(key);
  if (qualified) {
    ensurePackCatalog();
    return packByQualified?.get(packSkillId(qualified.packId, qualified.name));
  }
  const curated = curatedByName.get(key) ?? curatedByName.get(key.toLowerCase());
  if (curated) return curated;
  ensurePackCatalog();
  return packByCanonical?.get(key) ?? packByCanonical?.get(key.toLowerCase());
}

/** Every catalog entry: 60 curated skills plus every bundled pack skill (shared names under their qualified id). */
export function allCatalogEntries(): CatalogEntry[] {
  return [...curatedEntries, ...ensurePackCatalog()];
}

/** Every skill in the shared catalog. The array is cached after the first call. */
export function catalogSkills(): ParsedSkill[] {
  if (!catalogSkillsCache) catalogSkillsCache = allCatalogEntries().map((entry) => entry.skill);
  return catalogSkillsCache;
}

/** The 15 bundled packs with every skill they contain. */
export function bundledPackGroups(): BundledPackGroup[] {
  ensurePackCatalog();
  return packGroups ?? [];
}

/** Counts for the bundled pack browser: raw pack skills, reachable skills and any still hidden. */
export function bundledPackSummary(): BundledPackSummary {
  ensurePackCatalog();
  return packSummary ?? { packs: BUNDLED_PACKS.length, total: 0, available: 0, hidden: 0 };
}

/** Pack title for a skill once the pack index is loaded. Never triggers the 20 MB load itself. */
export function packTitleForLoadedSkill(name: string): string | undefined {
  const key = String(name ?? '').trim();
  return (packByCanonical?.get(key) ?? packByQualified?.get(key.toLowerCase()) ?? packByCanonical?.get(key.toLowerCase()))?.pack?.title;
}

/** The bundled pack a stored or catalog skill came from, without loading the pack index when the source is known. */
export function packInfoForSkill(skill: Pick<ParsedSkill, 'name' | 'source'>): BundledPackInfo | undefined {
  if (!skill) return undefined;
  const name = String(skill.name ?? '');
  if (curatedNames.has(name)) return undefined;
  const qualified = parsePackSkillId(name);
  if (qualified) return PACK_BY_ID.get(qualified.packId);
  const cached = packByCanonical?.get(name)?.pack ?? packByQualified?.get(name.toLowerCase())?.pack;
  if (cached) return cached;
  const source = typeof skill.source === 'string' ? skill.source : '';
  if (!source) return undefined;
  return BUNDLED_PACKS.find((pack) => source === pack.source || source.startsWith(`${pack.source} (`));
}

/** True when the skill is a bundled pack skill (curated skills with the same plain name stay curated). */
export function isBundledPackSkill(skill: Pick<ParsedSkill, 'name' | 'source'>): boolean {
  return !!packInfoForSkill(skill);
}

/** Pack info by id. Pure metadata; does not load skill text. */
export function bundledPackById(id: string): BundledPackInfo | undefined {
  return PACK_BY_ID.get(id);
}

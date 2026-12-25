/**
 * Full copies of the open skill libraries that come with Atlantis, kept as data under ./packs (built by
 * scripts/build-skill-packs.mjs and scripts/build-skill-packs-extra.mjs). The skills keep their original instructions
 * and text files; references shared by many Easel skills are stored once and attached to the skills that name them.
 */
import type { ParsedSkill, SkillResource } from './parseSkill';

type PackSkill = ParsedSkill & { shared?: string[]; source?: string };

const leadFinderRaw = require('./packs/lead-finder.json') as PackSkill[];
const socialRaw = require('./packs/social.json') as PackSkill[];
const sellbirdRaw = require('./packs/sellbird.json') as PackSkill[];
const easelRaw = require('./packs/easel.json') as PackSkill[];
const easelShared = require('./packs/easel-shared.json') as Record<string, string>;
const socialcrawlRaw = require('./packs/socialcrawl.json') as PackSkill[];
const benaiRaw = require('./packs/benai.json') as PackSkill[];
const profilespiderRaw = require('./packs/profilespider.json') as PackSkill[];
const tidyflowRaw = require('./packs/tidyflow.json') as PackSkill[];
const cpaRaw = require('./packs/cpa.json') as PackSkill[];
const bookkeepingRaw = require('./packs/bookkeeping.json') as PackSkill[];
const openaccountantRaw = require('./packs/openaccountant.json') as PackSkill[];
const financeskillsRaw = require('./packs/financeskills.json') as PackSkill[];
const taxfilerRaw = require('./packs/taxfiler.json') as PackSkill[];
const leadresearchRaw = require('./packs/leadresearch.json') as PackSkill[];
const b2boutreachRaw = require('./packs/b2boutreach.json') as PackSkill[];
const invoiceorganizerRaw = require('./packs/invoiceorganizer.json') as PackSkill[];

/** Drops the build-only fields and attaches the shared Easel reference files named by a skill. */
function resolvePack(raw: PackSkill[]): ParsedSkill[] {
  return raw.map((entry) => {
    const { shared, source: _source, ...skill } = entry;
    if (!shared?.length) return skill;
    const sharedFiles: SkillResource[] = shared
      .filter((key) => typeof easelShared[key] === 'string')
      .map((key) => ({ name: `shared/${key}`, text: easelShared[key] }));
    const first = skill.resources?.[0];
    if (!first && sharedFiles.length === Object.keys(easelShared).length) return { ...skill, resources: sharedFiles };
    return { ...skill, resources: [...(skill.resources ?? []), ...sharedFiles] };
  });
}

export const LEAD_FINDER_SKILLS = resolvePack(leadFinderRaw);
export const SOCIAL_SKILLS = resolvePack(socialRaw);
export const SELLBIRD_SKILLS = resolvePack(sellbirdRaw);
export const EASEL_SKILLS = resolvePack(easelRaw);
export const SOCIALCRAWL_SKILLS = resolvePack(socialcrawlRaw);
export const BENAI_SKILLS = resolvePack(benaiRaw);
export const PROFILESPIDER_SKILLS = resolvePack(profilespiderRaw);
export const TIDYFLOW_SKILLS = resolvePack(tidyflowRaw);
export const CPA_SKILLS = resolvePack(cpaRaw);
export const BOOKKEEPING_SKILLS = resolvePack(bookkeepingRaw);
export const OPENACCOUNTANT_SKILLS = resolvePack(openaccountantRaw);
export const FINANCESKILLS = resolvePack(financeskillsRaw);
export const TAXFILER_SKILLS = resolvePack(taxfilerRaw);
export const LEADRESEARCH_SKILLS = resolvePack(leadresearchRaw);
export const B2BOUTREACH_SKILLS = resolvePack(b2boutreachRaw);
export const INVOICEORGANIZER_SKILLS = resolvePack(invoiceorganizerRaw);

/** The accounting and tax packs: the skills the built-in Accountant agent specialises in. */
export const ACCOUNTANT_PACK_SKILLS: ParsedSkill[] = [
  ...CPA_SKILLS,
  ...BOOKKEEPING_SKILLS,
  ...TAXFILER_SKILLS,
  ...TIDYFLOW_SKILLS,
  ...OPENACCOUNTANT_SKILLS,
  ...FINANCESKILLS,
];

export const PACK_SKILLS: ParsedSkill[] = [
  ...LEAD_FINDER_SKILLS,
  ...SOCIAL_SKILLS,
  ...SELLBIRD_SKILLS,
  ...EASEL_SKILLS,
  ...SOCIALCRAWL_SKILLS,
  ...BENAI_SKILLS,
  ...PROFILESPIDER_SKILLS,
  ...TIDYFLOW_SKILLS,
  ...CPA_SKILLS,
  ...BOOKKEEPING_SKILLS,
  ...OPENACCOUNTANT_SKILLS,
  ...FINANCESKILLS,
  ...TAXFILER_SKILLS,
  ...LEADRESEARCH_SKILLS,
  ...B2BOUTREACH_SKILLS,
  ...INVOICEORGANIZER_SKILLS,
];

export const SOCIAL_SKILL_NAMES = SOCIAL_SKILLS.map((s) => s.name);
export const SELLBIRD_SKILL_NAMES = SELLBIRD_SKILLS.map((s) => s.name);
export const EASEL_SKILL_NAMES = EASEL_SKILLS.map((s) => s.name);
export const SOCIALCRAWL_SKILL_NAMES = SOCIALCRAWL_SKILLS.map((s) => s.name);
export const BENAI_SKILL_NAMES = BENAI_SKILLS.map((s) => s.name);
export const PROFILESPIDER_SKILL_NAMES = PROFILESPIDER_SKILLS.map((s) => s.name);
export const TIDYFLOW_SKILL_NAMES = TIDYFLOW_SKILLS.map((s) => s.name);
export const CPA_SKILL_NAMES = CPA_SKILLS.map((s) => s.name);
export const BOOKKEEPING_SKILL_NAMES = BOOKKEEPING_SKILLS.map((s) => s.name);
export const OPENACCOUNTANT_SKILL_NAMES = OPENACCOUNTANT_SKILLS.map((s) => s.name);
export const FINANCESKILLS_NAMES = FINANCESKILLS.map((s) => s.name);
export const TAXFILER_SKILL_NAMES = TAXFILER_SKILLS.map((s) => s.name);
export const LEADRESEARCH_SKILL_NAMES = LEADRESEARCH_SKILLS.map((s) => s.name);
export const B2BOUTREACH_SKILL_NAMES = B2BOUTREACH_SKILLS.map((s) => s.name);
export const INVOICEORGANIZER_SKILL_NAMES = INVOICEORGANIZER_SKILLS.map((s) => s.name);
export const ACCOUNTANT_SKILL_NAMES = ACCOUNTANT_PACK_SKILLS.map((s) => s.name);

/** Every Sellbird playbook and prompt as reference text for the built-in sales-outreach skill. */
export const SELLBIRD_RESOURCES: SkillResource[] = sellbirdRaw.map((entry) => ({
  name: `sellbird/${entry.source || entry.name}`,
  text: entry.body,
}));

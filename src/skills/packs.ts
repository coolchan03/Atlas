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
const b2boutreachRaw = require('./packs/b2boutreach.json') as PackSkill[];
const invoiceorganizerRaw = require('./packs/invoiceorganizer.json') as PackSkill[];
const hireyourmckRaw = require('./packs/hireyourmck.json') as PackSkill[];

/** License and source of each bundled pack, matching ATTRIBUTION.md and the license inventory. */
const PACK_META: Record<string, { license: string; source: string }> = {
  'lead-finder': { license: 'MIT', source: 'alexgodlewski/ai-skills' },
  social: { license: 'MIT', source: 'social-media-skills/skills' },
  sellbird: { license: 'AGPL-3.0', source: 'ethanplusai/sellbird' },
  easel: { license: 'Apache-2.0', source: 'ZJU-REAL/Easel' },
  socialcrawl: { license: 'MIT', source: 'socialcrawl/skills' },
  benai: { license: 'MIT', source: 'BenAIOS/benai-skills' },
  profilespider: { license: 'MIT', source: 'spiralcrew-ou/profilespider-agent-skills' },
  tidyflow: { license: 'MIT', source: 'tidyflowhq/accounting-firm-skills' },
  cpa: { license: 'MIT', source: 'adoptai/cpa-skills' },
  bookkeeping: { license: 'MIT', source: 'Receiptor-AI/bookkeeping-skills' },
  openaccountant: { license: 'MIT', source: 'openaccountant/skills' },
  financeskills: { license: 'MIT', source: 'GAJETOso/financeskills' },
  b2boutreach: { license: 'MIT', source: 'microsoft/cat-agent-skills' },
  invoiceorganizer: { license: 'MIT', source: 'CommandCodeAI/agent-skills' },
  hireyourmck: { license: 'MIT', source: 'brianlee0113/hire-your-mck' },
};

/** Drops the build-only fields and attaches the shared Easel reference files and pack license metadata. */
function resolvePack(raw: PackSkill[], pack: string): ParsedSkill[] {
  const meta = PACK_META[pack];
  return raw.map((entry) => {
    const { shared, source: _source, ...skill } = entry;
    const origin = _source ? `${meta.source} (${_source})` : meta.source;
    const tagged: ParsedSkill = { ...skill, license: meta.license, source: origin };
    if (!shared?.length) return tagged;
    const sharedFiles: SkillResource[] = shared
      .filter((key) => typeof easelShared[key] === 'string')
      .map((key) => ({ name: `shared/${key}`, text: easelShared[key] }));
    const first = tagged.resources?.[0];
    if (!first && sharedFiles.length === Object.keys(easelShared).length) return { ...tagged, resources: sharedFiles };
    return { ...tagged, resources: [...(tagged.resources ?? []), ...sharedFiles] };
  });
}

export const LEAD_FINDER_SKILLS = resolvePack(leadFinderRaw, 'lead-finder');
export const SOCIAL_SKILLS = resolvePack(socialRaw, 'social');
export const SELLBIRD_SKILLS = resolvePack(sellbirdRaw, 'sellbird');
export const EASEL_SKILLS = resolvePack(easelRaw, 'easel');
export const SOCIALCRAWL_SKILLS = resolvePack(socialcrawlRaw, 'socialcrawl');
export const BENAI_SKILLS = resolvePack(benaiRaw, 'benai');
export const PROFILESPIDER_SKILLS = resolvePack(profilespiderRaw, 'profilespider');
export const TIDYFLOW_SKILLS = resolvePack(tidyflowRaw, 'tidyflow');
export const CPA_SKILLS = resolvePack(cpaRaw, 'cpa');
export const BOOKKEEPING_SKILLS = resolvePack(bookkeepingRaw, 'bookkeeping');
export const OPENACCOUNTANT_SKILLS = resolvePack(openaccountantRaw, 'openaccountant');
export const FINANCESKILLS = resolvePack(financeskillsRaw, 'financeskills');
export const B2BOUTREACH_SKILLS = resolvePack(b2boutreachRaw, 'b2boutreach');
export const INVOICEORGANIZER_SKILLS = resolvePack(invoiceorganizerRaw, 'invoiceorganizer');
export const HIREYOURMCK_SKILLS = resolvePack(hireyourmckRaw, 'hireyourmck');

/** The accounting and tax packs: the skills the built-in Accountant agent specialises in. */
export const ACCOUNTANT_PACK_SKILLS: ParsedSkill[] = [
  ...CPA_SKILLS,
  ...BOOKKEEPING_SKILLS,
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
  ...B2BOUTREACH_SKILLS,
  ...INVOICEORGANIZER_SKILLS,
  ...HIREYOURMCK_SKILLS,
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
export const B2BOUTREACH_SKILL_NAMES = B2BOUTREACH_SKILLS.map((s) => s.name);
export const INVOICEORGANIZER_SKILL_NAMES = INVOICEORGANIZER_SKILLS.map((s) => s.name);
export const HIREYOURMCK_SKILL_NAMES = HIREYOURMCK_SKILLS.map((s) => s.name);
export const ACCOUNTANT_SKILL_NAMES = ACCOUNTANT_PACK_SKILLS.map((s) => s.name);

/** Every Sellbird playbook and prompt as reference text for the built-in sales-outreach skill. */
export const SELLBIRD_RESOURCES: SkillResource[] = sellbirdRaw.map((entry) => ({
  name: `sellbird/${entry.source || entry.name}`,
  text: entry.body,
}));

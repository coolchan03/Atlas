/**
 * Full copies of the open skill libraries that come with Atlantis, kept as data under ./packs (built by
 * scripts/build-skill-packs.mjs). The skills keep their original instructions and text files; references shared by
 * many Easel skills are stored once and attached to the skills that name them.
 */
import type { ParsedSkill, SkillResource } from './parseSkill';

type PackSkill = ParsedSkill & { shared?: string[]; source?: string };

const leadFinderRaw = require('./packs/lead-finder.json') as PackSkill[];
const socialRaw = require('./packs/social.json') as PackSkill[];
const sellbirdRaw = require('./packs/sellbird.json') as PackSkill[];
const easelRaw = require('./packs/easel.json') as PackSkill[];
const easelShared = require('./packs/easel-shared.json') as Record<string, string>;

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

export const PACK_SKILLS: ParsedSkill[] = [
  ...LEAD_FINDER_SKILLS,
  ...SOCIAL_SKILLS,
  ...SELLBIRD_SKILLS,
  ...EASEL_SKILLS,
];

export const SOCIAL_SKILL_NAMES = SOCIAL_SKILLS.map((s) => s.name);
export const SELLBIRD_SKILL_NAMES = SELLBIRD_SKILLS.map((s) => s.name);
export const EASEL_SKILL_NAMES = EASEL_SKILLS.map((s) => s.name);

/** Every Sellbird playbook and prompt as reference text for the built-in sales-outreach skill. */
export const SELLBIRD_RESOURCES: SkillResource[] = sellbirdRaw.map((entry) => ({
  name: `sellbird/${entry.source || entry.name}`,
  text: entry.body,
}));

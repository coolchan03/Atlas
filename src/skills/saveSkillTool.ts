/**
 * Saving a skill the assistant wrote, based on Hermes Agent's skill_manage create/update action. The draft is checked
 * against the same rules as an imported skill, shown to the person, and only saved after they say yes. Existing
 * reference files stay with an updated skill. Text only: nothing in a skill is run and it gives no new tools.
 */
import type { ToolDefinition } from '../services/tools/types';
import { parseSkill, skillSlug, SkillFormatError, type ParsedSkill } from './parseSkill';
import { reviewSkill } from './skillReview';
import { useSkills, type Skill } from './skillsStore';
import { confirm } from '../atlasTools/deviceTools';

export const SAVE_SKILL_TOOL_SPECS: ToolDefinition[] = [{
  id: 'save_skill',
  name: 'save_skill',
  displayName: 'Save a skill',
  icon: 'save',
  description: 'Save a reusable skill (instructions in SKILL.md format) so it can be used in later chats. Use after finishing a task with repeatable steps worth keeping, or when the person asks to remember how to do something as a skill. Give a lowercase name with hyphens, a description that starts with "Use when ..." and says when to use it (30 to 400 characters), and clear step-by-step instructions. A skill with the same name is replaced; its reference files are kept. The person sees the instructions and must agree before anything is saved. Text only: a skill cannot run programs or gain tools.',
  parameters: {
    name: { type: 'string', description: 'Short lowercase name with hyphens, such as weekly-bookkeeping; call it with /weekly-bookkeeping', required: true },
    description: { type: 'string', description: 'What the skill does and when to use it, starting with "Use when ..."', required: true },
    instructions: { type: 'string', description: 'The steps in Markdown, with headings or numbered steps', required: true },
  },
}];

const MAX_BODY_CHARS = 20000;

/** Builds the full skill text and checks it with the imported-skill rules. Pure, so the draft rules are tested. */
export function buildSkillDraft(args: Record<string, unknown>): { text: string; parsed: ParsedSkill } {
  const name = skillSlug(String(args.name ?? ''));
  if (!name) throw new Error('Give the skill a name using letters, numbers and hyphens.');
  const description = String(args.description ?? '').replace(/\s+/g, ' ').trim();
  if (!description) throw new Error('Say what the skill does and when to use it.');
  const body = String(args.instructions ?? args.body ?? '').trim();
  if (!body) throw new Error('Give the steps for the skill.');
  if (body.length > MAX_BODY_CHARS) throw new Error('The skill instructions are too long. Keep them under 20,000 characters.');
  const text = `---\nname: ${name}\ndescription: ${description}\n---\n\n${body}\n`;
  const failed = reviewSkill(text).filter((check) => !check.ok);
  if (failed.length) throw new Error(`The skill needs these fixes before saving: ${failed.map((check) => check.reason).join(' ')}`);
  try {
    return { text, parsed: parseSkill(text) };
  } catch (error) {
    if (error instanceof SkillFormatError) throw new Error(error.message);
    throw error;
  }
}

const skillPreview = (parsed: ParsedSkill): string => {
  const body = parsed.body.length > 1200 ? `${parsed.body.slice(0, 1200)}\n...` : parsed.body;
  return `/${parsed.name}\n${parsed.description}\n\n${body}`;
};

/** Shows the skill to the person, then saves or updates it. Existing reference files are kept. */
export async function runSaveSkillTool(args: Record<string, unknown>): Promise<string> {
  const { parsed } = buildSkillDraft(args);
  const existing: Skill | undefined = useSkills.getState().skills.find((skill) => skill.name === parsed.name);
  const verb = existing ? 'update' : 'save';
  const ok = await confirm(
    `${existing ? 'Update' : 'Save'} the skill /${parsed.name}?`,
    `The assistant wants to ${verb} this skill:\n\n${skillPreview(parsed)}\n\nA skill is instructions only. It does not run programs or gain tools.`,
    existing ? 'Update' : 'Save',
  );
  if (!ok) return 'The person did not allow saving the skill. Nothing was saved.';
  const saved: ParsedSkill = existing?.resources?.length ? { ...parsed, resources: existing.resources } : parsed;
  useSkills.getState().add(saved);
  const name = `/${parsed.name}`;
  if (existing) {
    const off = existing.enabled ? '' : ' It is still switched off in Skills; turn it on there to use it.';
    return `Updated the skill ${name}.${off}`;
  }
  return `Saved the skill ${name}. It is on for this device; call it with ${name} or let the assistant use it when a message fits.`;
}

/**
 * Skill review: a checklist over a skill file's text. Pure. Each check returns pass or fail with a reason, so the
 * reviewer sees what to fix rather than a single score.
 */
export interface SkillCheck { id: string; ok: boolean; reason: string }

export function reviewSkill(text: string): SkillCheck[] {
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  const front = fm?.[1] ?? '';
  const body = fm ? text.slice(fm[0].length) : text;
  const name = /^name:\s*(\S.*)$/m.exec(front)?.[1]?.trim() ?? '';
  const desc = /^description:\s*(\S.*)$/m.exec(front)?.[1]?.trim() ?? '';
  return [
    { id: 'frontmatter', ok: !!fm, reason: fm ? 'Has frontmatter.' : 'Add a --- block with name and description at the top.' },
    { id: 'name', ok: /^[a-z0-9][a-z0-9-]{1,63}$/.test(name), reason: name ? 'Name is lowercase with hyphens.' : 'Add a name in lowercase with hyphens.' },
    { id: 'description', ok: desc.length >= 30 && desc.length <= 400, reason: 'The description should say when to use the skill (30 to 400 characters).' },
    { id: 'trigger', ok: /\buse (this|when)\b|\bwhen\b/i.test(desc), reason: 'The description should name the trigger, such as "Use when".' },
    { id: 'steps', ok: /^#{1,3}\s|^\d+\.\s|^- /m.test(body), reason: 'The body should have steps or headings the agent can follow.' },
    { id: 'length', ok: body.split('\n').length <= 500, reason: 'Keep the body under 500 lines; move long reference material into a separate file.' },
    { id: 'no-secrets', ok: !/(api[_-]?key|secret|password)\s*[:=]\s*\S{8,}/i.test(text), reason: 'No credential values in the skill text.' },
  ];
}

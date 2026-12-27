/** A skill can be read from an https address that returns SKILL.md text; bad links and large files are refused. */
import { skillFromUrl } from '../../../src/skills/importSkill';

const SKILL = '---\nname: Link Skill\ndescription: Use when a link gives a short checklist.\n---\nRead the list first.';

describe('skill from a web address', () => {
  afterEach(() => { (global as any).fetch = undefined; });

  it('reads the text of a SKILL.md file and parses it', async () => {
    (global as any).fetch = jest.fn(async () => ({ ok: true, status: 200, text: async () => SKILL }));
    const skill = await skillFromUrl('https://raw.example.com/skills/link/SKILL.md');
    expect(skill.name).toBe('link-skill');
    expect(skill.body).toContain('Read the list first');
  });

  it('refuses a link that is not https, a failed reply and a file that is too big', async () => {
    await expect(skillFromUrl('http://example.com/SKILL.md')).rejects.toThrow(/https:\/\//);
    (global as any).fetch = jest.fn(async () => ({ ok: false, status: 404, text: async () => '' }));
    await expect(skillFromUrl('https://example.com/missing')).rejects.toThrow(/status 404/);
    (global as any).fetch = jest.fn(async () => ({ ok: true, status: 200, text: async () => 'x'.repeat(210 * 1024) }));
    await expect(skillFromUrl('https://example.com/huge')).rejects.toThrow(/too big/);
  });
});

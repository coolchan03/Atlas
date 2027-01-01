import fs from 'fs';
import path from 'path';
import { BUNDLED_PACKS } from '../../../src/skills/catalog';
import { PACK_SKILLS } from '../../../src/skills/packs';

const PACKS_DIR = path.join(__dirname, '../../../src/skills/packs');
const PACK_FILES = fs.readdirSync(PACKS_DIR)
  .filter((name) => name.endsWith('.json') && name !== 'easel-shared.json')
  .sort();

const NAME = /^[a-z0-9][a-z0-9-]{1,63}$/;

describe('bundled skill pack data integrity', () => {
  it('ships every pack file with the expected pack catalog entry', () => {
    expect(BUNDLED_PACKS).toHaveLength(15);
    expect(PACK_FILES).toHaveLength(15);
    expect(PACK_SKILLS).toHaveLength(590);
  });

  it('keeps every raw pack entry parseable with valid names, descriptions and bodies', () => {
    for (const file of PACK_FILES) {
      const entries = JSON.parse(fs.readFileSync(path.join(PACKS_DIR, file), 'utf8')) as Array<Record<string, unknown>>;
      expect(Array.isArray(entries)).toBe(true);
      const names = new Set<string>();
      for (const entry of entries) {
        const name = entry.name;
        expect(typeof name).toBe('string');
        expect(name).toMatch(NAME);
        expect(names.has(name as string)).toBe(false);
        names.add(name as string);
        expect(typeof entry.description).toBe('string');
        expect((entry.description as string).trim().length).toBeGreaterThan(0);
        expect((entry.description as string).length).toBeLessThanOrEqual(1024);
        expect(typeof entry.body).toBe('string');
        expect((entry.body as string).trim().length).toBeGreaterThan(0);
        if (entry.userInvocable !== undefined) expect(typeof entry.userInvocable).toBe('boolean');
        if (entry.needs !== undefined) expect(Array.isArray(entry.needs)).toBe(true);
        if (entry.resources !== undefined) {
          expect(Array.isArray(entry.resources)).toBe(true);
          for (const resource of entry.resources as Array<Record<string, unknown>>) {
            expect(typeof resource.name).toBe('string');
            expect(typeof resource.text).toBe('string');
          }
        }
      }
    }
  });

  it('resolves all pack skills with unique names, license and source metadata', () => {
    const names = new Set<string>();
    for (const skill of PACK_SKILLS) {
      expect(skill.name).toMatch(NAME);
      expect(names.has(skill.name)).toBe(false);
      names.add(skill.name);
      expect(skill.description.trim().length).toBeGreaterThan(0);
      expect(skill.description.length).toBeLessThanOrEqual(1024);
      expect(skill.body.trim().length).toBeGreaterThan(0);
      expect(skill.license).toBeTruthy();
      expect(skill.source).toBeTruthy();
      if (skill.resources) {
        for (const resource of skill.resources) {
          expect(typeof resource.name).toBe('string');
          expect(typeof resource.text).toBe('string');
        }
      }
    }
    expect(names.size).toBe(590);
  });

  it('does not contain an obvious hard-coded credential value', () => {
    const credential = /\b(?:api[_-]?key|secret|password|token)\s*[:=]\s*["']?([A-Za-z0-9_-]{20,})/gi;
    for (const skill of PACK_SKILLS) {
      for (const match of `${skill.description}\n${skill.body}`.matchAll(credential)) {
        // Placeholder words such as "your_key_here" are documentation, not secrets.
        expect(match[1]).toMatch(/placeholder|your|example|sample|change|here|xxx/i);
      }
    }
  });
});

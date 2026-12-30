/** A skill that brings its own scripts: listed and run in the Windows app, left out everywhere else. */
import { findCatalogSkill } from '../../../src/skills/catalog';
import { runsOnThisBuild } from '../../../src/skills/skillsHere';
import { analyzeSkillCapability } from '../../../src/skills/skillCapabilities';
import { prepareSkillScripts } from '../../../src/skills/skillScripts';
import { useWorkFolder } from '../../../src/coding/workFolder';

const files = new Map<string, string>();
const g = globalThis as { atlasHost?: unknown };

beforeEach(() => {
  files.clear();
  g.atlasHost = { fsRaw: { mkdir: async () => {}, write: async (p: string, d: Uint8Array) => { files.set(p, new TextDecoder().decode(d)); } } };
});
afterEach(() => { delete g.atlasHost; useWorkFolder.getState().clear(); });

const aging = () => findCatalogSkill('ar-aging-tie-out')!;

it('is offered in the Windows app only', () => {
  expect(runsOnThisBuild(aging(), 'windows')).toBe(true);
  expect(runsOnThisBuild(aging(), 'android')).toBe(false);
  expect(runsOnThisBuild(aging(), 'web')).toBe(false);
});

it('needs Python under whatever name Windows gives it', () => {
  const on = (programs: string[]) => analyzeSkillCapability(aging(), { runsScripts: true, availablePrograms: programs });
  expect(on([]).missingPrograms).toContain('python3');
  expect(on(['python']).blocked).toBe(false);
});

it('puts the scripts in the work folder and says how to run them', async () => {
  expect(await prepareSkillScripts(aging())).toMatch(/no work folder/);
  expect(files.size).toBe(0);
  useWorkFolder.getState().setFolder('C:\\work\\books');
  const note = await prepareSkillScripts(aging());
  expect(note).toContain('C:\\work\\books\\.atlantis-skills\\ar-aging-tie-out');
  expect([...files.keys()]).toContain('/C:/work/books/.atlantis-skills/ar-aging-tie-out/scripts/ar_aging.py');
  expect([...files.values()][0].length).toBeGreaterThan(1000);
});

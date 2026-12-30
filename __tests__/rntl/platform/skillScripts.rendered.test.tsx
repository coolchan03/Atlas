/** A skill that brings its own scripts: listed and run in the Windows app, left out everywhere else. */
import { findCatalogSkill } from '../../../src/skills/catalog';
import { runsOnThisBuild } from '../../../src/skills/skillsHere';
import { analyzeSkillCapability } from '../../../src/skills/skillCapabilities';
import { prepareSkillScripts } from '../../../src/skills/skillScripts';
import { useWorkFolder } from '../../../src/coding/workFolder';
import { executeToolCall } from '../../../src/services/tools';
import { pythonSandbox } from '../../../src/services/sandbox/pythonSandbox';
import { useChatStore } from '../../../src/stores/chatStore';
import { useSkills } from '../../../src/skills/skillsStore';

const files = new Map<string, string>();
const g = globalThis as { atlasHost?: unknown };

beforeEach(() => {
  files.clear();
  g.atlasHost = { fsRaw: { mkdir: async () => {}, write: async (p: string, d: Uint8Array) => { files.set(p, new TextDecoder().decode(d)); } } };
});
afterEach(() => { delete g.atlasHost; useWorkFolder.getState().clear(); });

const aging = () => findCatalogSkill('ar-aging-tie-out')!;

it('is offered on every version, since its script runs in the app', () => {
  for (const target of ['android', 'web', 'windows'] as const) expect(runsOnThisBuild(aging(), target)).toBe(true);
  expect(analyzeSkillCapability(aging())).toMatchObject({ scriptHost: 'app', blocked: false, programs: [] });
});

it('offers Node and Bash scripts in the Windows app only, and names the program they need', () => {
  const builder = findCatalogSkill('web-artifacts-builder')!;
  expect([runsOnThisBuild(builder, 'windows'), runsOnThisBuild(builder, 'android'), runsOnThisBuild(builder, 'web')]).toEqual([true, false, false]);
  const onWindows = analyzeSkillCapability(builder, { platform: 'windows', runsScripts: true });
  expect(onWindows.scriptHost).toBe('computer');
  expect(onWindows.programs).toContain('bash');
});

it('keeps a skill that needs the internet to the Windows app, with Python under any name', () => {
  const crawl = findCatalogSkill('socialcrawl')!;
  expect(runsOnThisBuild(crawl, 'android')).toBe(false);
  expect(runsOnThisBuild(crawl, 'windows')).toBe(true);
  const on = (programs: string[]) => analyzeSkillCapability(crawl, { runsScripts: true, availablePrograms: programs }).missingPrograms;
  expect(on([])).toContain('python3');
  expect(on(['python', 'curl'])).toEqual([]);
});

it('runs a script from a chat with the attached file, and saves the workbook it makes', async () => {
  // The web view that holds Python is the device part; this stands in for it and answers as the page would.
  let page = '';
  const stop = pythonSandbox.subscribe((req) => {
    if (!req) return;
    page = req.html;
    setTimeout(() => {
      pythonSandbox.receive(JSON.stringify({ atlas: 'python', requestId: req.id, kind: 'out', text: 'TIED OUT.' }));
      pythonSandbox.receive(JSON.stringify({ atlas: 'python', requestId: req.id, kind: 'done', ok: true, files: [{ name: 'tie-out.xlsx', base64: 'UEsDBA==' }] }));
    }, 0);
  });
  useSkills.setState({ skills: [] });
  useSkills.getState().add(aging());
  const conversationId = useChatStore.getState().createConversation('m');
  useChatStore.getState().addMessage(conversationId, { role: 'user', content: 'Tie this out', attachments: [{ id: 'a', type: 'document', uri: '', fileName: 'aging.csv', textContent: 'customer,open_balance\nSample Co,10' }] });
  const run = await executeToolCall({ id: '1', name: 'activate_skill', arguments: { skill: 'ar-aging-tie-out', script: 'scripts/ar_aging.py', arguments: ['--aging', 'aging.csv'] }, context: { conversationId } });
  stop();
  expect(run.error).toBeUndefined();
  expect(run.content).toContain('TIED OUT.');
  expect(run.content).toMatch(/Skill files\/ar-aging-tie-out\/tie-out\.xlsx/);
  expect(run.content).toContain('Input files it could read: aging.csv.');
  expect(page).toContain('skills/builtin/ar-aging-tie-out/scripts/ar_aging.py');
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

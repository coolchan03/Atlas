/**
 * A writer's story bible, saved through the save_story_bible tool in a writing project. Each fact lands under its section, the
 * other sections stay as they were, and the document is in the project's files. Fakes only the device boundary: Keystore bridge,
 * files, embeddings.
 */
import { NativeModules, Platform } from 'react-native';

const mockFiles = new Map<string, string>();
jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/docs', CachesDirectoryPath: '/cache',
  exists: jest.fn(async (p: string) => mockFiles.has(p)),
  readFile: jest.fn(async (p: string) => mockFiles.get(p)),
  writeFile: jest.fn(async (p: string, d: string) => { mockFiles.set(p, d); }),
  stat: jest.fn(async (p: string) => { if (!mockFiles.has(p)) throw new Error('ENOENT'); return { isFile: () => true }; }),
  unlink: jest.fn(async (p: string) => { mockFiles.delete(p); }),
  mkdir: jest.fn(async () => undefined),
}));
const DIM = 64;
const vec = (t: string) => {
  const v = new Array(DIM).fill(0);
  t.toLowerCase().split(/[^a-z]+/).filter(Boolean).forEach((w) => { let h = 0; for (const c of w) h = (h * 31 + c.charCodeAt(0)) % DIM; v[h] += 1; });
  return v;
};
jest.mock('../../../src/services/rag/embedding', () => ({
  embeddingService: {
    isLoaded: () => true, load: async () => undefined,
    embed: async (t: string) => vec(t), embedBatch: async (ts: string[]) => ts.map(vec),
  },
}));
jest.mock('../../../src/services/rag/database', () => ({
  ragDatabase: { ensureReady: async () => undefined, getDocumentsByProject: () => [], isPathIndexed: () => false },
}));
jest.mock('../../../src/stores/protectionState', () => ({
  unlockedProjectPin: (id: string) => (id === 'writing' ? '123456' : undefined),
  isProtectedProjectUnlocked: (id: string) => id === 'writing',
  rememberProjectPin: jest.fn(), forgetProjectPin: jest.fn(), forgetAllProjectPins: jest.fn(),
  unlockedProjectIds: () => ['writing'], unlockedProjectEntries: () => [['writing', '123456']],
}));
jest.mock('../../../src/stores/protectedProjectStorage', () => ({
  unlockedProjectPin: (id: string) => (id === 'writing' ? '123456' : undefined),
  isProtectedProjectUnlocked: (id: string) => id === 'writing',
  protectedProjectStorage: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined },
}));

import { useProjectStore } from '../../../src/stores/projectStore';
import { protectedVault } from '../../../src/stores/protectedProjectVault';
import { executeToolCall } from '../../../src/services/tools/handlers';
import { ragService } from '../../../src/services/rag';

const enc = (t: string) => `atlasitem:v1:${Buffer.from(t).toString('base64')}`;
const dec = (b: string) => Buffer.from(b.slice(13), 'base64').toString();

beforeAll(async () => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
  (NativeModules as any).AtlasDevice = {
    encryptProtectedItem: async (_k: string, _i: string, plain: string) => enc(plain),
    decryptProtectedItem: async (_k: string, _i: string, blob: string) => dec(blob),
    commitProtectedVaultFile: async (key: string, blob: string) => { mockFiles.set(`/docs/atlas-protected-docs/${key}.vault`, blob); return true; },
  };
  useProjectStore.setState({ projects: [{ id: 'writing', name: 'Novel', description: '', systemPrompt: 'Be a careful editor.',
    pinVerifier: 'pin:v1:123456', protectedBlob: enc('{}'), createdAt: 'x', updatedAt: 'x' } as any] });
  await protectedVault.open('writing', '123456', 'pin:v1:123456');
});

require('../../utils/registerStores').registerStoreRefs();

const save = (args: Record<string, unknown>) =>
  executeToolCall({ id: `bible-${Math.random()}`, name: 'save_story_bible', context: { projectId: 'writing' }, arguments: args } as any);

it('the first character creates the story bible in the project files, under its section', async () => {
  const r = await save({ section: 'characters', content: 'Mara: a ferry pilot who will not swim.' });
  expect(r.error).toBeUndefined();
  expect(r.content).toMatch(/^Saved to the Characters section/);
  expect(protectedVault.list('writing').map((d) => d.name)).toContain('Story bible.md');

  const bible = await ragService.readProjectNote('writing', 'Story bible.md');
  expect(bible?.text).toContain('## Characters\n\nMara: a ferry pilot who will not swim.');
  expect(bible?.text).toContain('## Places'); // the other sections of the template are kept
  expect(bible?.text.startsWith('# Story bible')).toBe(true);
});

it('a place is added under Places, and Mara stays under Characters', async () => {
  await save({ section: 'places', content: 'The Tern: a harbour town on the north coast.' });
  const text = (await ragService.readProjectNote('writing', 'Story bible.md'))!.text;
  expect(text).toMatch(/## Characters\n\nMara: a ferry pilot who will not swim\.\n\n## Places\n\nThe Tern: a harbour town/);
});

it('replace rewrites only its own section and keeps the rest of the bible', async () => {
  await save({ section: 'characters', mode: 'replace', content: 'Mara: harbour master, learned to swim at twelve.' });
  const text = (await ragService.readProjectNote('writing', 'Story bible.md'))!.text;
  expect(text).not.toContain('will not swim');
  expect(text).toContain('Mara: harbour master, learned to swim at twelve.');
  expect(text).toContain('The Tern: a harbour town on the north coast.');
});

it('a section name the tool does not know is refused and nothing is written', async () => {
  const before = (await ragService.readProjectNote('writing', 'Story bible.md'))!.text;
  const r = await save({ section: 'villains', content: 'The Duke.' });
  expect(r.content).toMatch(/Name the section to save to: characters, places, timeline, rules/);
  expect((await ragService.readProjectNote('writing', 'Story bible.md'))!.text).toBe(before);
});

it('a chat outside any project is told there is no story bible to save to', async () => {
  const r = await executeToolCall({ id: 'bible-x', name: 'save_story_bible', arguments: { section: 'places', content: 'Nowhere.' } } as any);
  expect(r.content).toMatch(/not in a project/);
});

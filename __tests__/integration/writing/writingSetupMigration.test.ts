/** Existing writing projects get "Book so far.md" once, without touching projects that already have it or other kinds. */
import RNFS from 'react-native-fs';

jest.mock('../../../src/services/rag', () => ({
  ragService: { getDocumentsByProject: jest.fn(), indexDocument: jest.fn() },
}));

import { ragService } from '../../../src/services/rag';
import { useProjectStore } from '../../../src/stores/projectStore';
import { migrateWritingProjects } from '../../../src/projects/projectSetupWriter';

const docs = new Map<string, Array<{ name: string }>>();
const getDocs = ragService.getDocumentsByProject as jest.Mock;
const index = ragService.indexDocument as jest.Mock;

beforeEach(async () => {
  await useProjectStore.persist.rehydrate();
  docs.clear();
  (RNFS.mkdir as jest.Mock).mockClear();
  (RNFS.writeFile as jest.Mock).mockClear();
  getDocs.mockReset();
  index.mockReset();
  getDocs.mockImplementation(async (id: string) => docs.get(id) ?? []);
  index.mockImplementation(async (item: { projectId: string; fileName: string }) => {
    docs.get(item.projectId)?.push({ name: item.fileName });
  });
  useProjectStore.setState({
    projects: [
      { id: 'p-old', kind: 'writing', name: 'Night Ferry', createdAt: '', updatedAt: '', icon: '#000', description: '', systemPrompt: '' },
      { id: 'p-done', kind: 'writing', name: 'Old Book', createdAt: '', updatedAt: '', icon: '#000', description: '', systemPrompt: '' },
      { id: 'p-gen', kind: 'general', name: 'Notes', createdAt: '', updatedAt: '', icon: '#000', description: '', systemPrompt: '' },
    ] as any,
  });
  docs.set('p-old', []);
  docs.set('p-done', [{ name: 'Book so far.md' }]);
  docs.set('p-gen', []);
});

it('adds the missing book file to existing writing projects and runs only once', async () => {
  expect(await migrateWritingProjects()).toEqual(['p-old']);
  expect((RNFS.writeFile as jest.Mock).mock.calls).toHaveLength(1);
  const [path, content] = (RNFS.writeFile as jest.Mock).mock.calls[0];
  expect(path).toMatch(/project_p-old\/Book so far\.md$/);
  expect(content).toBe('# Book so far\n');
  expect(index).toHaveBeenCalledWith(expect.objectContaining({ projectId: 'p-old', fileName: 'Book so far.md' }));
  expect(docs.get('p-old')).toEqual([{ name: 'Book so far.md' }]);

  expect(await migrateWritingProjects()).toEqual([]);
  expect((RNFS.writeFile as jest.Mock).mock.calls).toHaveLength(1);
});

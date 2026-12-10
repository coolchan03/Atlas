import { ragService } from '../../../src/services/rag';
import { projectDocumentNames } from '../../../src/teams/projectDocuments';
import { runChecks } from '../../../src/teams/checks';

jest.mock('../../../src/services/rag', () => ({
  ragService: {
    getDocumentsByProject: jest.fn(async (projectId: string) => (
      projectId === 'book' ? [{ name: 'Style guide.md' }] : [{ name: 'Pump manual.pdf' }]
    )),
  },
}));

it('the documents check reads only the team project, not documents in other projects', async () => {
  const names = await projectDocumentNames('book');
  expect(names).toEqual(['Style guide.md']);
  const hits = runChecks(
    [{ id: 'd', kind: 'documents', name: 'Required', required: ['Pump manual'] }],
    'Any draft.',
    names,
  );
  expect(hits.map((h) => h.passage)).toEqual(['Pump manual']);
});

it('a team with no project has no project documents to check against', async () => {
  expect(await projectDocumentNames(undefined)).toEqual([]);
  expect(ragService.getDocumentsByProject).not.toHaveBeenCalledWith(undefined);
});

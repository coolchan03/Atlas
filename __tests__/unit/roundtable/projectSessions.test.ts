const mockProject: any = { id: 'business-1', name: 'Demo Business', kind: 'business' as const };
const mockUpdateProject = jest.fn();
const mockSearchProject = jest.fn();
const mockFormatForPrompt = jest.fn();
const mockSaveProjectNote = jest.fn();
let mockUnlocked = true;

jest.mock('../../../src/stores/projectStore', () => ({
  useProjectStore: { getState: () => ({ getProject: (id: string) => id === mockProject.id ? mockProject : undefined, updateProject: mockUpdateProject }) },
}));
jest.mock('../../../src/stores/protectionState', () => ({ isProtectedProjectUnlocked: () => mockUnlocked }));
jest.mock('../../../src/services/rag', () => ({
  ragService: { searchProject: (...args: unknown[]) => mockSearchProject(...args), saveProjectNote: (...args: unknown[]) => mockSaveProjectNote(...args) },
  retrievalService: { formatForPrompt: (...args: unknown[]) => mockFormatForPrompt(...args) },
}));

import type { Session } from '../../../src/roundtable/engine';
import { addProjectContext, projectRoundtables, roundtableDecisionText, saveProjectRoundtable, saveRoundtableDecision } from '../../../src/roundtable/projectSessions';

const session = (overrides: Partial<Session> = {}): Session => ({
  id: 'roundtable-1', projectId: 'business-1', formatId: 'business-team', topic: 'Pricing', notes: '', roles: [], steps: [], cursor: 1,
  turns: [{ role: 'ceo', name: 'CEO', text: 'Approve the monthly plan and review it in June.' }], summary: '', summarized: 0, state: '', status: 'done', createdAt: Date.parse('2026-01-02T00:00:00Z'),
  ...overrides,
});

beforeEach(() => {
  mockUnlocked = true;
  mockUpdateProject.mockReset();
  mockSearchProject.mockReset().mockResolvedValue({ chunks: [] });
  mockFormatForPrompt.mockReset().mockReturnValue('<knowledge_base>Project excerpts</knowledge_base>');
  mockSaveProjectNote.mockReset().mockResolvedValue(42);
});

it('saves bounded sessions to their Business project and refuses a locked project', () => {
  saveProjectRoundtable(session({ status: 'running' }));
  expect(mockUpdateProject).toHaveBeenCalledWith('business-1', { businessRoundtables: [expect.objectContaining({ id: 'roundtable-1', status: 'stopped' })] });
  expect(projectRoundtables({ ...mockProject, businessRoundtables: [session()] })).toHaveLength(1);
  mockUnlocked = false;
  mockProject.pinVerifier = 'verifier';
  try { expect(() => saveProjectRoundtable(session())).toThrow(/Unlock this project/); }
  finally { delete mockProject.pinVerifier; }
});

it('keeps only the eight newest project sessions', () => {
  const previous = Array.from({ length: 9 }, (_, index) => session({ id: `old-${index}` }));
  Object.assign(mockProject, { businessRoundtables: previous });
  saveProjectRoundtable(session({ id: 'newest' }));
  const saved = mockUpdateProject.mock.calls[0][1].businessRoundtables as Session[];
  expect(saved).toHaveLength(8);
  expect(saved[0].id).toBe('newest');
  expect(saved.some((item) => item.id === 'old-8')).toBe(false);
  delete mockProject.businessRoundtables;
});

it('adds only retrieved, formatted project context to the roundtable notes', async () => {
  const result = await addProjectContext(session({ notes: 'Owner-provided assumption' }), 'business-1');
  expect(mockSearchProject).toHaveBeenCalledWith('business-1', 'Pricing', { contextLength: 1800, topK: 5 });
  expect(mockFormatForPrompt).toHaveBeenCalledTimes(1);
  expect(result.projectId).toBe('business-1');
  expect(result.notes).toContain('Owner-provided assumption');
  expect(result.notes).toContain('<knowledge_base>Project excerpts</knowledge_base>');
});

it('previews and writes the CEO decision to the shared Business decisions document', async () => {
  const current = session();
  expect(roundtableDecisionText(current)).toContain('review it in June');
  await expect(saveRoundtableDecision('business-1', current)).resolves.toBe(42);
  expect(mockSaveProjectNote).toHaveBeenCalledWith({
    projectId: 'business-1', name: 'Business decisions.md', mode: 'append',
    text: '## Pricing — 2026-01-02\n\nApprove the monthly plan and review it in June.',
  });
});

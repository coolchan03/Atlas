/**
 * A book kept as a folder inside the writing folder: the project screen offers to summarise it, start a book from it, or elaborate it, and
 * the Book card lists it by its path. Fakes only the model call and the document store.
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { ProjectActionsSection } from '../../../src/screens/ProjectActionsSection';
import { BookCard } from '../../../src/book/BookCard';
import { useBookRuns } from '../../../src/book/bookRun';
import { useProjectStore } from '../../../src/stores/projectStore';
import { completeSmallTask } from '../../../src/services/engines';
import { ragService } from '../../../src/services/rag';

jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
jest.mock('../../../src/services/rag', () => ({
  ragService: { saveProjectNote: jest.fn(async () => undefined), getDocumentsByProject: jest.fn(), readDocumentText: jest.fn() },
}));

const DOCS: Record<string, { id: number; name: string }[]> = {
  writing: [],
  novel: [{ id: 1, name: 'Chapter 1' }, { id: 2, name: 'Summary' }],
  empty: [],
};
const TEXT: Record<number, string> = { 1: 'Mara finds the lighthouse locked.', 2: 'an old summary that must not be read back in' };

beforeEach(() => {
  jest.clearAllMocks();
  useBookRuns.setState({ runs: [] });
  useProjectStore.setState({ projects: [
    { id: 'writing', name: 'Writing' }, { id: 'novel', name: 'The Lighthouse', parentId: 'writing' }, { id: 'empty', name: 'Blank', parentId: 'writing' },
  ] as never });
  (ragService.getDocumentsByProject as jest.Mock).mockImplementation(async (id: string) => DOCS[id] ?? []);
  (ragService.readDocumentText as jest.Mock).mockImplementation(async (_id: string, doc: number) => TEXT[doc]);
});

it('summarises the whole writing folder from the books inside it and saves a Summary document', async () => {
  (completeSmallTask as jest.Mock).mockResolvedValue('Mara and the locked lighthouse.');
  const screen = render(<ProjectActionsSection projectId="writing" />);
  fireEvent.press(screen.getByTestId('project-action-summary'));

  await waitFor(() => expect(screen.getByTestId('project-action-result')).toBeTruthy());
  expect(screen.getByText(/Saved a summary of 1 document as "Summary"/)).toBeTruthy();
  const prompt = (completeSmallTask as jest.Mock).mock.calls[0][0][0].content as string;
  expect(prompt).toContain('Mara finds the lighthouse locked.');
  expect(prompt).not.toContain('an old summary');
  expect(ragService.saveProjectNote).toHaveBeenCalledWith(expect.objectContaining({ projectId: 'writing', name: 'Summary', mode: 'replace' }));
});

it("keeps a child project's files out of parent folder actions unless the child shares them", async () => {
  const { scopeOf } = require('../../../src/writing/projectActions');
  useProjectStore.setState({ projects: [
    { id: 'writing', name: 'Writing' },
    { id: 'private-book', name: 'Private book', parentId: 'writing', shareContentWithParent: false },
  ] as never });
  expect(scopeOf('writing')).toEqual(['writing']);
  useProjectStore.getState().updateProject('private-book', { shareContentWithParent: true });
  expect(scopeOf('writing')).toEqual(['writing', 'private-book']);
});

it('bounds parent folder scope when legacy project data contains a cycle', () => {
  const { scopeOf } = require('../../../src/writing/projectActions');
  useProjectStore.setState({ projects: [
    { id: 'a', name: 'A', parentId: 'b' },
    { id: 'b', name: 'B', parentId: 'a' },
  ] as never });
  expect(scopeOf('a')).toEqual(['a', 'b']);
});

it('starts a book from a folder with documents, and says so in place when there is nothing to read', async () => {
  const screen = render(<ProjectActionsSection projectId="novel" />);
  fireEvent.press(screen.getByTestId('project-action-book'));
  await waitFor(() => expect(screen.getByText(/Started the book "The Lighthouse"/)).toBeTruthy());
  expect(useBookRuns.getState().runs[0]).toMatchObject({ projectId: 'novel', title: 'The Lighthouse' });

  const blank = render(<ProjectActionsSection projectId="empty" />);
  fireEvent.press(blank.getByTestId('project-action-book'));
  await waitFor(() => expect(blank.getByText(/nothing in this project to read yet/)).toBeTruthy());
  expect(useBookRuns.getState().runs).toHaveLength(1);
});

it('lists a book inside the writing folder by its path and starts it from its documents when no idea is typed', async () => {
  const screen = render(<BookCard />);
  expect(screen.getByText('Writing / The Lighthouse')).toBeTruthy();
  fireEvent.press(screen.getByTestId('book-project-novel'));
  fireEvent.press(screen.getByTestId('book-add'));
  await waitFor(() => expect(useBookRuns.getState().runs).toHaveLength(1));
  expect(useBookRuns.getState().runs[0].premise).toContain('Mara finds the lighthouse locked.');

  fireEvent.press(screen.getByTestId('book-project-empty'));
  fireEvent.press(screen.getByTestId('book-add'));
  await waitFor(() => expect(screen.getByText(/nothing in this project to read yet/)).toBeTruthy());
  expect(useBookRuns.getState().runs).toHaveLength(1);
});

describe('a book from a project chats and files', () => {
  const { useChatStore } = require('../../../src/stores/chatStore');
  const msg = (role: string, content: string) => ({ id: `${role}-${content.length}`, role, content, timestamp: 1 });

  beforeEach(() => {
    useChatStore.setState({ conversations: [
      { id: 'c1', title: 'Plot ideas', projectId: 'novel', createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', modelId: 'm', messages: [msg('user', 'Mara keeps a lighthouse logbook.'), msg('assistant', 'The logbook could hide the keeper clue.'), msg('system', 'hidden system text')] },
      { id: 'c2', title: 'Locked', projectId: 'novel', pinVerifier: 'v', createdAt: '2026-12-02T00:00:00Z', updatedAt: '2026-12-02T00:00:00Z', modelId: 'm', messages: [msg('user', 'a private locked note')] },
      { id: 'c3', title: 'Elsewhere', projectId: 'other', createdAt: '2026-12-03T00:00:00Z', updatedAt: '2026-12-03T00:00:00Z', modelId: 'm', messages: [msg('user', 'not this project')] },
    ] });
  });
  afterEach(() => useChatStore.setState({ conversations: [] }));

  it('uses the chat messages and the files, skips locked chats, and does not start a second book for the same project', async () => {
    const { startBookFromProject } = require('../../../src/writing/projectActions');
    const first = await startBookFromProject('novel');
    expect(first.message).toMatch(/from 1 chat and 1 file/);
    const premise = useBookRuns.getState().runs[0].premise;
    expect(premise).toContain('Me: Mara keeps a lighthouse logbook.');
    expect(premise).toContain('Shelly: The logbook could hide the keeper clue.');
    expect(premise).toContain('Mara finds the lighthouse locked.');
    expect(premise).not.toContain('hidden system text');
    expect(premise).not.toContain('a private locked note');
    expect(premise).not.toContain('not this project');

    const again = await startBookFromProject('novel');
    expect(again.runId).toBe(first.runId);
    expect(useBookRuns.getState().runs).toHaveLength(1);
  });

  it('starts a book from chats alone when the project has no files', async () => {
    useChatStore.setState({ conversations: [{ id: 'c4', title: 'Only chat', projectId: 'empty', createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', modelId: 'm', messages: [msg('user', 'A story about a fox.')] }] });
    const { startBookFromProject } = require('../../../src/writing/projectActions');
    const r = await startBookFromProject('empty');
    expect(r.message).toMatch(/from 1 chat and 0 files/);
    expect(useBookRuns.getState().runs[0].premise).toContain('A story about a fox.');
  });

  it('reads every chat in the project in full, however many and however long they are', async () => {
    const big = (n: number) => `${n}-START ${'x'.repeat(9000)} ${n}-END`;
    useChatStore.setState({ conversations: [1, 2, 3, 4].map((n) => ({
      id: `big${n}`, title: `Chat ${n}`, projectId: 'empty', createdAt: `2026-12-0${n}T00:00:00Z`, updatedAt: `2026-12-0${n}T00:00:00Z`, modelId: 'm',
      messages: [msg('user', big(n)), msg('assistant', `Reply ${n} ${'y'.repeat(5000)} REPLY-END-${n}`)],
    })) });
    const { startBookFromProject } = require('../../../src/writing/projectActions');
    const r = await startBookFromProject('empty');
    expect(r.message).toMatch(/from 4 chats and 0 files/);
    const premise = useBookRuns.getState().runs[0].premise;
    for (const n of [1, 2, 3, 4]) {
      expect(premise).toContain(`${n}-START`);
      expect(premise).toContain(`${n}-END`);
      expect(premise).toContain(`REPLY-END-${n}`);
    }
    expect(premise).not.toMatch(/Only the first part was read/);
  });

  it('does not make a book from blank setup documents only', async () => {
    const templates: Record<number, string> = { 10: '# Story bible\n\n## Characters\n\n## Places\n', 11: '# Running summary\n', 12: '# Book so far\n' };
    const docs = [{ id: 10, name: 'Story bible.md' }, { id: 11, name: 'Running summary.md' }, { id: 12, name: 'Book so far.md' }];
    (ragService.getDocumentsByProject as jest.Mock).mockImplementation(async (id: string) => (id === 'empty' ? docs : []));
    (ragService.readDocumentText as jest.Mock).mockImplementation(async (_id: string, doc: number) => templates[doc] ?? '');
    useChatStore.setState({ conversations: [] });
    const { startBookFromProject } = require('../../../src/writing/projectActions');
    const r = await startBookFromProject('empty');
    expect(r.runId).toBeUndefined();
    expect(r.message).toMatch(/nothing in this project to read yet/);
    expect(useBookRuns.getState().runs).toHaveLength(0);
  });

  it('writes the book from a chat menu, using the project files and all the project chats', async () => {
    (completeSmallTask as jest.Mock).mockImplementation(async (m: Array<{ content: string }>) => (/Write the outline/.test(m[0].content) ? '1. First\n2. Second' : 'written text'));
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(((_t: string, _m: string, buttons: Array<{ text: string; onPress?: () => void }>) => {
      buttons?.find((b) => b.text === 'Write a book')?.onPress?.();
    }) as never);
    const { chatWorkMenu } = require('../../../src/chats/chatWorkMenu');
    chatWorkMenu({ title: 'Plot ideas', projectId: 'novel', messages: [{ role: 'user', content: 'Mara keeps a lighthouse logbook.' }] });
    await waitFor(() => expect(useBookRuns.getState().runs).toHaveLength(1));
    const run = useBookRuns.getState().runs[0];
    expect(run.premise).toContain('Me: Mara keeps a lighthouse logbook.');
    expect(run.premise).toContain('Mara finds the lighthouse locked.');
    expect(run.premise).not.toContain('a private locked note');
    await waitFor(() => expect(useBookRuns.getState().runs[0].status).toBe('done'));
    expect(alert).toHaveBeenCalledWith('Plot ideas', expect.stringMatching(/Writing has started/));
    alert.mockRestore();
  });
});

it('uses an existing story bible and starts the run at the outline stage', async () => {
  const bible = '# Story bible\n\n## Characters\n\nMara keeps the lighthouse.';
  (ragService.getDocumentsByProject as jest.Mock).mockImplementation(async (id: string) => (id === 'novel' ? [{ id: 20, name: 'Story bible.md' }] : []));
  (ragService.readDocumentText as jest.Mock).mockResolvedValue(bible);
  const { startBookFromProject } = require('../../../src/writing/projectActions');
  const started = await startBookFromProject('novel');
  expect(started.message).toMatch(/starts from your story bible/);
  const run = useBookRuns.getState().runs[0];
  expect(run.stage).toBe(1);
  expect(run.texts.bible).toEqual([bible]);
  expect(run.premise).toContain('Story bible.md');
});

it('presses Write a book from this and starts writing straight away', async () => {
  const { useChatStore } = require('../../../src/stores/chatStore');
  useChatStore.setState({ conversations: [
    { id: 'c1', title: 'Plot ideas', projectId: 'novel', createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', modelId: 'm', messages: [{ id: 'u1', role: 'user', content: 'Mara keeps a lighthouse logbook.', timestamp: 1 }] },
  ] });
  (completeSmallTask as jest.Mock).mockImplementation(async (m: Array<{ content: string }>) => (/Write the outline/.test(m[0].content) ? '1. First\n2. Second' : 'written text'));
  const screen = render(<ProjectActionsSection projectId="novel" />);
  fireEvent.press(screen.getByTestId('project-action-book'));
  await waitFor(() => expect(screen.getByText(/Writing has started/)).toBeTruthy());
  const run = useBookRuns.getState().runs[0];
  expect(run.status).not.toBe('ready');
  await waitFor(() => expect(useBookRuns.getState().runs[0].status).toBe('done'));
  expect(ragService.saveProjectNote).toHaveBeenCalledWith(expect.objectContaining({ name: 'Book - 1 Story bible.md' }));
  expect(ragService.saveProjectNote).toHaveBeenCalledWith(expect.objectContaining({ name: 'Book - Published.md' }));
  const firstPrompt = (completeSmallTask as jest.Mock).mock.calls[0][0][0].content as string;
  expect(firstPrompt).toContain('Mara keeps a lighthouse logbook.');
  expect(firstPrompt).not.toContain('an old summary');
});

it('announces the project action result to screen readers', async () => {
  (completeSmallTask as jest.Mock).mockResolvedValue('Mara and the locked lighthouse.');
  const screen = render(<ProjectActionsSection projectId="writing" />);
  fireEvent.press(screen.getByTestId('project-action-summary'));
  await waitFor(() => expect(screen.getByTestId('project-action-result')).toBeTruthy());
  expect(screen.getByTestId('project-action-result').props.accessibilityLiveRegion).toBe('polite');
});

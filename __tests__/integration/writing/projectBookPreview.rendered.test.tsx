/** Book preview sheet: the export section shows title, summary, counts and chapters from real compiled documents. */
let mockProjects: any[] = [];
let mockDocs: Array<{ id: number; name: string }> = [];
let mockTexts: Record<number, string> = {};

jest.mock('../../../src/stores/projectStore', () => {
  const useProjectStore: any = (selector?: any) => {
    const state = { projects: mockProjects };
    return selector ? selector(state) : state;
  };
  useProjectStore.getState = () => ({ projects: mockProjects });
  return { useProjectStore };
});
jest.mock('../../../src/services/rag', () => ({
  ragService: {
    getDocumentsByProject: jest.fn(async () => mockDocs),
    readDocumentText: jest.fn(async (_project: string, docId: number) => mockTexts[docId] ?? ''),
  },
}));

import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { ProjectActionsSection } from '../../../src/screens/ProjectActionsSection';

beforeEach(() => {
  jest.clearAllMocks();
  mockProjects = [{ id: 'story', name: 'The Lighthouse', description: 'A keeper mystery.', kind: 'writing' }];
  mockDocs = [{ id: 1, name: 'Book - Published.md' }, { id: 2, name: 'Book - 1 Story bible.md' }];
  mockTexts = {
    1: '# The Lighthouse\n\n## Chapter 1: The Door\n\nMara finds it locked.\n\n### Inside\n\nA clue waits under the stairs.',
    2: '# Story bible\n\nNotes that must not appear in the final story book.',
  };
});

it('opens a preview sheet with the title, summary, counts and chapter list from the final published story', async () => {
  const view = render(<ProjectActionsSection projectId="story" />);
  fireEvent.press(view.getByTestId('project-book-preview'));
  await waitFor(() => expect(view.getByTestId('project-book-preview-title')).toBeTruthy());
  expect(view.getByTestId('project-book-preview-title').props.children).toBe('The Lighthouse');
  expect(view.getByTestId('project-book-preview-summary').props.children).toBe('A keeper mystery.');
  const stats = String(view.getByTestId('project-book-preview-stats').props.children);
  expect(stats).toContain('1 chapter');
  expect(stats).toContain('words');
  expect(stats).toContain('1 heading');
  expect(view.getByText('1. Chapter 1: The Door')).toBeTruthy();
  expect(view.queryByText(/Notes that must not appear/)).toBeNull();
});

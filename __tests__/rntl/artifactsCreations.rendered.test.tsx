/**
 * Artifacts shows every result of the AI in one list: files, images made in chat and books written for a project. Hidden
 * images and books in protected projects stay out of the all list, and tapping an image or a book opens its own screen.
 */
const mockNavigate = jest.fn();
let mockParams: Record<string, unknown> | undefined;
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn(), canGoBack: () => true }),
  useRoute: () => ({ params: mockParams }),
}));
import React from 'react';
import { fireEvent, render, within } from '@testing-library/react-native';
import { ArtifactsScreen, useLibraryView } from '../../src/screens/ArtifactsScreen';
import { useArtifacts } from '../../src/artifacts/store';
import { useAppStore } from '../../src/stores/appStore';
import { useChatStore } from '../../src/stores/chatStore';
import { useProjectStore } from '../../src/stores/projectStore';
import { useBookRuns, type BookRun } from '../../src/book/bookRun';
import type { GeneratedImage } from '../../src/types';
import '../../src/artifacts/editors/register';

const art = (id: string, title: string, projectId?: string) => ({
  id, title, format: 'markdown' as const, source: projectId ? { conversationId: `chat-${id}`, messageId: 'm1', projectId } : undefined,
  revisions: [{ id: `${id}-r1`, text: 'Body text', createdAt: 1 }],
});

const image = (id: string, prompt: string, conversationId?: string): GeneratedImage => ({
  id, prompt, imagePath: `/tmp/${id}.png`, width: 512, height: 512, steps: 10, seed: 1, modelId: 'sd',
  createdAt: '2026-01-15T10:00:00.000Z', conversationId,
});

const book = (id: string, title: string, projectId: string, status: BookRun['status'] = 'running'): BookRun => ({
  id, projectId, title, premise: 'A ship and a storm', status, stage: 2, unit: 0, chapters: ['One', 'Two'], texts: {}, createdAt: 100,
});

const chat = (id: string, projectId?: string) => ({
  id, title: 'Chat', messages: [], modelId: 'm', createdAt: '1', updatedAt: '1',
  ...(projectId ? { projectId } : {}),
});

beforeEach(() => {
  mockNavigate.mockClear();
  mockParams = undefined;
  useLibraryView.setState({ openId: undefined, projectId: undefined });
  useProjectStore.setState({ projects: [
    { id: 'novel', name: 'Novel', createdAt: 1, updatedAt: 1 },
  ] } as never);
  useChatStore.setState({ conversations: [chat('chat-doc'), chat('chat-art', 'novel'), chat('chat-other')] } as never);
  useArtifacts.setState({ artifacts: [art('doc-1', 'Letter'), art('proj-doc', 'Novel notes', 'novel')] });
  useAppStore.setState({
    generatedImages: [
      image('img-1', 'A red boat', 'chat-art'),
      image('img-hidden', 'Private drawing', 'chat-other'),
      image('img-other', 'Loose drawing', 'chat-doc'),
    ],
    hiddenImages: [{ id: 'img-hidden', kind: 'private' }],
  });
  useBookRuns.setState({ runs: [book('book-1', 'The Lighthouse', 'novel')] });
});

it('lists files, images and books together, without hidden images', () => {
  const s = render(<ArtifactsScreen />);
  expect(s.getByTestId('library-item-doc-1')).toBeTruthy();
  expect(s.getByTestId('library-image-img-1')).toBeTruthy();
  expect(s.getByTestId('library-book-book-1')).toBeTruthy();
  expect(s.queryByTestId('library-image-img-hidden')).toBeNull();
  expect(within(s.getByTestId('library-image-img-1')).getByText(/Image · 512×512/)).toBeTruthy();
  expect(within(s.getByTestId('library-book-book-1')).getByText(/Book · Novel · Writing · 2 chapters/)).toBeTruthy();
});

it('filters to images or books and opens them on their own screen', () => {
  const s = render(<ArtifactsScreen />);
  fireEvent.press(s.getByTestId('library-kind-image'));
  expect(s.getByTestId('library-image-img-1')).toBeTruthy();
  expect(s.queryByTestId('library-item-doc-1')).toBeNull();
  expect(s.queryByTestId('library-book-book-1')).toBeNull();
  fireEvent.press(s.getByTestId('library-image-img-1'));
  expect(mockNavigate).toHaveBeenCalledWith('Gallery', { imageId: 'img-1' });

  fireEvent.press(s.getByTestId('library-kind-book'));
  expect(s.getByTestId('library-book-book-1')).toBeTruthy();
  expect(s.queryByTestId('library-image-img-1')).toBeNull();
  fireEvent.press(s.getByTestId('library-book-book-1'));
  expect(mockNavigate).toHaveBeenCalledWith('ProjectDetail', { projectId: 'novel' });
});

it('searches image prompts and book titles as well as file contents', () => {
  const s = render(<ArtifactsScreen />);
  fireEvent.changeText(s.getByTestId('library-search'), 'lighthouse');
  expect(s.getByTestId('library-book-book-1')).toBeTruthy();
  expect(s.queryByTestId('library-item-doc-1')).toBeNull();
  expect(s.queryByTestId('library-image-img-1')).toBeNull();

  fireEvent.changeText(s.getByTestId('library-search'), 'red boat');
  expect(s.getByTestId('library-image-img-1')).toBeTruthy();
  expect(s.queryByTestId('library-book-book-1')).toBeNull();
});

it('shows only the project files, images and books inside a project', () => {
  useLibraryView.setState({ projectId: 'novel' });
  const s = render(<ArtifactsScreen />);
  expect(s.getByTestId('library-item-proj-doc')).toBeTruthy();
  expect(s.getByTestId('library-image-img-1')).toBeTruthy();
  expect(s.getByTestId('library-book-book-1')).toBeTruthy();
  expect(s.queryByTestId('library-item-doc-1')).toBeNull();
  expect(s.queryByTestId('library-image-img-other')).toBeNull();
});

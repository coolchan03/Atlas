/** Saving the same file from a chat twice makes versions, a changed block can be compared, and code exports as a code file. */
const mockNavigateRef = jest.fn();
jest.mock('../../src/utils/navigationRef', () => ({ navigationRef: { navigate: (...a: unknown[]) => mockNavigateRef(...a) } }));
jest.mock('../../src/atlasTools/deviceTools', () => ({ workspaceDir: async () => '/ws' }));
import React from 'react';
import RNFS from 'react-native-fs';
import { fireEvent, render } from '@testing-library/react-native';
import { MarkdownText } from '../../src/components/MarkdownText';
import { useChatStore } from '../../src/stores/chatStore';
import { useProjectStore } from '../../src/stores/projectStore';
import { useArtifacts } from '../../src/artifacts/store';
import { exportArtifact } from '../../src/artifacts/export';

const first = 'export const total = 1;';
const second = 'export const total = 2;\nexport const tax = 0;';
const reply = (body: string) => `\`\`\`ts title=src/cart.ts\n${body}\n\`\`\``;

beforeEach(() => {
  mockNavigateRef.mockClear();
  useProjectStore.setState({ projects: [] } as never);
  useArtifacts.setState({ artifacts: [] });
  useChatStore.setState({ activeConversationId: 'c1', conversations: [{ id: 'c1', title: 'Cart', messages: [
    { id: 'm1', role: 'assistant', content: reply(first) },
    { id: 'm2', role: 'assistant', content: reply(second) },
  ] }] } as never);
});

it('adds a version instead of a second copy, then compares the changed block with it', () => {
  const one = render(<MarkdownText>{reply(first)}</MarkdownText>);
  expect(one.queryByTestId('code-view-compare')).toBeNull();
  fireEvent.press(one.getByTestId('code-view-save'));
  const saved = useArtifacts.getState().artifacts;
  expect(saved).toHaveLength(1);
  expect(saved[0]).toEqual(expect.objectContaining({ format: 'code', language: 'typescript', title: 'src/cart.ts' }));

  const two = render(<MarkdownText>{reply(second)}</MarkdownText>);
  expect(two.getByTestId('code-view-save').props.accessibilityLabel).toBe('Save version');
  fireEvent.press(two.getByTestId('code-view-compare'));
  expect(two.getByTestId('revision-compare-title').props.children).toBe('Compare with saved version');
  expect(two.getByText('+ export const tax = 0;')).toBeTruthy();
  expect(two.getByText('- export const total = 1;')).toBeTruthy();

  fireEvent.press(two.getByTestId('code-view-save'));
  const after = useArtifacts.getState().artifacts;
  expect(after).toHaveLength(1);
  expect(after[0].revisions.map((r) => r.text)).toEqual([first, second]);
});

it('exports saved code with its own file extension', async () => {
  const id = useArtifacts.getState().create({ title: 'src/cart.ts', format: 'code', language: 'typescript', text: first });
  const artifact = useArtifacts.getState().artifacts.find((a) => a.id === id)!;
  const path = await exportArtifact(artifact, artifact.revisions[0].id);
  expect(path).toMatch(/^\/ws\/Artifacts\/src_cart-export[\w-]*\.ts$/);
  expect(RNFS.writeFile).toHaveBeenCalledWith(path, first, 'utf8');
});

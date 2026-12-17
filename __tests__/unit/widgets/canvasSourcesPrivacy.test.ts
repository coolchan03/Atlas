import { useChatStore } from '../../../src/stores/chatStore';
import { recentChatTitles } from '../../../src/widgets/canvas/canvasSources';

afterEach(() => useChatStore.setState({ conversations: [], activeConversationId: null } as any));

it('keeps private, locked, protected and project chat titles out of the global widget source', () => {
  useChatStore.setState({ conversations: [
    { id: 'ordinary', title: 'Personal todo', updatedAt: '2026-12-16T10:00:00Z' },
    { id: 'private', title: 'Incognito subject', updatedAt: '2026-12-16T12:00:00Z', isPrivate: true },
    { id: 'locked', title: 'Locked subject', updatedAt: '2026-12-16T11:00:00Z', pinVerifier: 'hash' },
    { id: 'sealed', title: 'Sealed subject', updatedAt: '2026-12-16T13:00:00Z', protectedBlob: 'ciphertext' },
    { id: 'project', title: 'Project subject', updatedAt: '2026-12-16T14:00:00Z', projectId: 'project-1' },
    { id: 'archived', title: 'Archived subject', updatedAt: '2026-12-16T15:00:00Z', isArchived: true },
  ] } as any);

  expect(recentChatTitles()).toEqual(['Personal todo']);
});

import { collectNotes } from '../../../src/notes/corpus';
import { useChatStore } from '../../../src/stores/chatStore';

const message = (content: string) => ({ id: content, role: 'user', content, timestamp: Date.now() });
const chat = (id: string, content: string, extra: Record<string, unknown> = {}) => ({
  id, title: id, messages: [message(content)], updatedAt: new Date().toISOString(), ...extra,
});

describe('personal notes retrieval boundary', () => {
  it('indexes unfiled ordinary chats but never project, incognito, or PIN-protected chats', () => {
    useChatStore.setState({ conversations: [
      chat('ordinary', 'PERSONAL_NOTE_ORDINARY_SENTENCE'),
      chat('project', 'PROJECT_NOTE_SECRET', { projectId: 'business-project' }),
      chat('locked-project', 'LOCKED_PROJECT_NOTE_SECRET', { projectId: 'pinned-project' }),
      chat('incognito', 'INCOGNITO_NOTE_SECRET', { isPrivate: true }),
      chat('locked', 'LOCKED_NOTE_SECRET', { pinVerifier: 'pin-hash' }),
      chat('sealed', 'SEALED_NOTE_SECRET', { protectedBlob: 'ciphertext' }),
    ] } as never);

    const text = collectNotes().map((passage) => passage.text).join('\n');
    expect(text).toContain('PERSONAL_NOTE_ORDINARY_SENTENCE');
    expect(text).not.toContain('PROJECT_NOTE_SECRET');
    expect(text).not.toContain('LOCKED_PROJECT_NOTE_SECRET');
    expect(text).not.toContain('INCOGNITO_NOTE_SECRET');
    expect(text).not.toContain('LOCKED_NOTE_SECRET');
    expect(text).not.toContain('SEALED_NOTE_SECRET');
  });
});

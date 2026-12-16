import { chatStoreRef, projectStoreRef } from '../../stores/storeRefs';

/** Private, PIN-locked, protected-project and unknown chat scopes stay in memory only. */
export function isSessionOnlyChat(chatId: string | undefined): boolean {
  if (!chatId) return false;
  try {
    const chat = chatStoreRef().getState().conversations.find((item: { id: string }) => item.id === chatId);
    if (!chat) return true;
    if (chat.isPrivate || chat.pinVerifier || chat.protectedBlob) return true;
    if (!chat.projectId) return false;
    const project = projectStoreRef().getState().getProject(chat.projectId);
    return !project || !!project.pinVerifier || !!project.protectedBlob;
  } catch { return true; }
}

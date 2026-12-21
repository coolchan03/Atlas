import { chatStoreRef, projectStoreRef } from '../../stores/storeRefs';

/** These tools read or create a single device-wide role runner that persists goals and results outside the chat. */
export const SESSION_ONLY_BACKGROUND_TOOL_IDS = new Set(['start_role', 'role_status', 'answer_role', 'stop_role', 'needs_person', 'write_book', 'start_long_run']);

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

/** Chat identifiers are private-session metadata; do not retain them in persistent diagnostics. */
export function diagnosticChatId(chatId: string | undefined): string {
  return !chatId ? 'none' : isSessionOnlyChat(chatId) ? 'session-only' : chatId;
}

/** Native/model errors may echo private prompts; keep their details out of persistent diagnostics. */
export function diagnosticChatError(chatId: string | undefined, error: unknown): unknown {
  return isSessionOnlyChat(chatId) ? '[private or protected chat error details omitted]' : error;
}

/** Global profile memory may read or write only from an ordinary, unfiled personal chat. */
export function isGlobalPersonalChat(chatId: string | undefined): boolean {
  if (!chatId) return false;
  try {
    const chat = chatStoreRef().getState().conversations.find((item: { id: string }) => item.id === chatId);
    return !!chat && !chat.isPrivate && !chat.pinVerifier && !chat.protectedBlob && !chat.projectId;
  } catch { return false; }
}

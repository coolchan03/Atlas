import { useChatStore } from '../../stores/chatStore';
import { useArtifacts } from '../../artifacts/store';
import { findCodeArtifact, type Artifact } from '../../artifacts/model';
import { assertPublicPin } from '../../pins/privacy';

/** The finished reply in the open chat that holds this code, if any. */
function codeSource(code: string): { chatId: string; messageId: string } | undefined {
  const chat = useChatStore.getState().getActiveConversation?.();
  const message = chat ? [...chat.messages].reverse().find((m) => m.role === 'assistant' && typeof m.content === 'string' && m.content.includes(code)) : undefined;
  return chat && message ? { chatId: chat.id, messageId: message.id } : undefined;
}

/** The code artifact already saved from this chat under this name, so the viewer can compare against it. */
export function savedCodeFor(title: string): Artifact | undefined {
  const chatId = useChatStore.getState().activeConversationId;
  return chatId ? findCodeArtifact(useArtifacts.getState().artifacts, chatId, title.trim().slice(0, 100) || 'Code') : undefined;
}

/**
 * Keeps a code block from the open chat in Artifacts, linked to the reply it came from, and opens it there. Saving a block with
 * the same file name from the same chat again adds a version to that artifact instead of a second copy, so versions can be
 * compared. Only an ordinary chat's finished reply can be saved: the artifact store refuses private and locked chats.
 */
export function saveCodeToArtifacts({ code, title, language }: { code: string; title: string; language?: string }, openIt = false): string {
  const source = codeSource(code);
  if (!source) throw new Error('Only code from a finished reply in this chat can be saved.');
  const name = title.trim().slice(0, 100) || 'Code';
  const store = useArtifacts.getState();
  const existing = findCodeArtifact(store.artifacts, source.chatId, name);
  let id: string;
  if (existing) {
    assertPublicPin({ id: source.messageId, conversationId: source.chatId });
    store.save(existing.id, existing.revisions[existing.revisions.length - 1].id, { title: name, text: code });
    id = existing.id;
  } else {
    id = store.create({ title: name, format: 'code', language, text: code, source: { conversationId: source.chatId, messageId: source.messageId } });
  }
  // Beside the chat on a tablet or unfolded foldable, full screen on a phone.
  if (openIt) require('../../tablet/workspaceStore').openBeside('Artifacts', { artifactId: id }, name);
  return id;
}

/**
 * Opens code from a reply in the code editor. A file already saved from this chat opens as that file (this block's text
 * loaded as an unsaved edit when it differs, so Save adds a version); otherwise it opens as a new, unsaved code file.
 * Phones show the editor full screen; wide windows open it in a workspace tab. Private and protected chats are refused.
 */
export function openCodeInEditor({ code, title, language }: { code: string; title: string; language?: string }, savedId?: string): string {
  // An open file is kept on this device, so only code from an ordinary chat's finished reply may open: never a private or locked chat.
  const source = codeSource(code);
  if (!source) throw new Error('Only code from a finished reply in this chat can be opened in the editor.');
  try { assertPublicPin({ id: source.messageId, conversationId: source.chatId }); }
  catch { throw new Error('Code from a private or protected chat stays in that chat, so it cannot be opened in the editor. You can still copy it.'); }
  const { openArtifact, openNewFile, findEditorInstance } = require('../../artifacts/editorSession');
  const { useWidgetInstances } = require('../../widgets/host/instances');
  const { showInstance } = require('../../artifacts/editors/show');
  let id: string;
  const busy = savedId ? findEditorInstance(savedId) : undefined;
  if (savedId && !busy?.dirty) {
    id = openArtifact(savedId);
    const inst = useWidgetInstances.getState().instances[id];
    if (inst.state.text !== code) useWidgetInstances.getState().setState(id, { ...inst.state, text: code }, true);
  } else {
    id = openNewFile('code', { title: title.trim().slice(0, 100), text: code, language });
  }
  showInstance(id);
  return id;
}

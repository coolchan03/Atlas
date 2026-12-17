import RNFS from 'react-native-fs';
import { pick, keepLocalCopy, types, isErrorWithCode, errorCodes } from '@react-native-documents/picker';
import { localUniqueId } from '../utils/uniqueId';
import { HISTORY_LIMIT, parseExternalHistory, type HistoryProvider, type HistoryPreview, importedConversations } from './externalHistory';
import { useAppStore } from '../stores/appStore';
import { useChatStore } from '../stores/chatStore';
import { useAuthStore } from '../stores/authStore';
import { generationSession } from '../services/generationSession';

export async function pickExternalHistory(provider: HistoryProvider): Promise<HistoryPreview | null> {
  let local: string | undefined;
  try {
    const [file] = await pick({ mode: 'open', type: [types.json, types.allFiles], allowMultiSelection: false });
    if (!file) return null;
    if (file.size != null && file.size > HISTORY_LIMIT) throw new Error('Choose a JSON file under 16 MB.');
    const [copy] = await keepLocalCopy({ files: [{ uri: file.uri, fileName: `${localUniqueId('history')}.json` }], destination: 'cachesDirectory' });
    if (copy?.status !== 'success') throw new Error('Could not copy the selected file to Atlantis.');
    local = decodeURIComponent(copy.localUri).replace(/^file:\/\//, '');
    const bytes = Number((await RNFS.stat(local)).size);
    if (!Number.isSafeInteger(bytes) || bytes < 1 || bytes > HISTORY_LIMIT) throw new Error('Choose a nonempty JSON file under 16 MB.');
    return parseExternalHistory(await RNFS.readFile(local, 'utf8'), provider);
  } catch (error) {
    if (isErrorWithCode(error) && error.code === errorCodes.OPERATION_CANCELED) return null;
    throw error;
  } finally { if (local) await RNFS.unlink(local).catch(() => undefined); }
}
export function saveExternalHistory(preview: HistoryPreview, selected: ReadonlySet<string>): number {
  const auth = useAuthStore.getState();
  if (auth.isEnabled && auth.isLocked) throw new Error('Open Atlantis before importing a conversation.');
  if (!useChatStore.persist.hasHydrated()) throw new Error('Chat history is still opening.');
  const state = useChatStore.getState();
  if (state.isStreaming || state.isThinking || generationSession.getConversationId() || useAppStore.getState().isGeneratingImage) throw new Error('Finish the current generation before importing history.');
  const app = useAppStore.getState();
  const model = app.downloadedModels.find(m => m.id === app.activeModelId) ?? app.downloadedModels[0];
  const rows = importedConversations(preview,{selected,existingIds:new Set(state.conversations.map(c=>c.id)),modelId:model?.id??'imported-history'});
  if (rows.length) useChatStore.setState(s => ({ conversations: [...rows, ...s.conversations] }));
  return rows.length;
}

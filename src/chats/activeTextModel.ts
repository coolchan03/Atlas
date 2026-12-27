import { useAppStore, useRemoteServerStore } from '../stores';

/**
 * The text model a new chat should use: the active remote text model when one is connected, otherwise the active local model.
 * Matches useActiveTextModel, so a button that starts a chat never says "no model" while a remote model is active.
 */
export function activeTextModelIdForChat(): string | null {
  const remote = useRemoteServerStore.getState();
  if (remote.activeServerId && remote.activeRemoteTextModelId) {
    const known = (remote.discoveredModels[remote.activeServerId] || []).some((m) => m.id === remote.activeRemoteTextModelId);
    if (known) return remote.activeRemoteTextModelId;
  }
  return useAppStore.getState().activeModelId || null;
}

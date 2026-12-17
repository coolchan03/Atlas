/**
 * Privacy log owner: records what left the phone each time a message goes to a remote model.
 * Local replies never call this. The generation service calls it once per remote dispatch.
 */
import type { Message, RemoteServer } from '../types';
import { useRemoteServerStore } from '../stores/remoteServerStore';
import { usePrivacyLogStore, type PrivacyLogEntry } from '../stores/privacyLogStore';
import { isSessionOnlyChat } from './tools/chatPrivacy';

/** The host and port a server endpoint points at, without the scheme, path or any user:password part. */
export function destinationOf(endpoint: string): string {
  return endpoint.replace(/^[a-z]+:\/\//i, '').replace(/^[^/?#]*@/, '').split(/[/?#]/)[0];
}

/** Counts of what a dispatch carries. Only counts are kept, never the text. */
export function summarizeOutbound(messages: Message[]): Pick<PrivacyLogEntry, 'messageCount' | 'characterCount' | 'imageCount'> {
  return messages.reduce((acc, m) => ({
    messageCount: acc.messageCount + 1,
    characterCount: acc.characterCount + (m.content?.length ?? 0),
    imageCount: acc.imageCount + (m.attachments ?? []).filter((a) => a.type === 'image').length,
  }), { messageCount: 0, characterCount: 0, imageCount: 0 });
}

function activeRemoteServer(): { server: RemoteServer; modelId: string } | null {
  const { activeServerId, activeRemoteTextModelId, getServerById } = useRemoteServerStore.getState();
  if (!activeServerId) return null;
  const server = getServerById(activeServerId);
  return server ? { server, modelId: activeRemoteTextModelId ?? '' } : null;
}

/** Record that these messages are being sent to the active remote server. No-op when no remote server is active. */
export function recordRemoteSend(conversationId: string, messages: Message[]): void {
  const active = activeRemoteServer();
  if (!active) return;
  usePrivacyLogStore.getState().append({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    conversationId,
    sentAt: Date.now(),
    serverName: active.server.name,
    destination: destinationOf(active.server.endpoint),
    modelId: active.modelId,
    ephemeral: isSessionOnlyChat(conversationId),
    ...summarizeOutbound(messages),
  });
}

/** The entries for one chat, oldest first. */
export function privacyLogFor(conversationId: string, entries: PrivacyLogEntry[]): PrivacyLogEntry[] {
  return entries.filter((e) => e.conversationId === conversationId);
}

/**
 * "Ask a stronger model": sends one hard question (the conversation up to a reply) to a model on the person's own
 * remote server, without switching the chat's model, and adds the second answer to the chat, labelled with the
 * model that wrote it. Uses the active remote text model, or else the first model found on a saved server.
 */
import type { Message } from '../types';
import type { RemoteModel, RemoteServer } from '../types/remoteServer';

export interface StrongerTarget { server: RemoteServer; model: RemoteModel }
interface RemoteState {
  servers: RemoteServer[];
  discoveredModels: Record<string, RemoteModel[]>;
  activeServerId: string | null;
  activeRemoteTextModelId: string | null;
}

const MAX_HISTORY = 12;
const TIMEOUT_MS = 180000;

export function pickStrongerTarget(s: RemoteState): StrongerTarget | null {
  const byId = (id: string | null) => s.servers.find((x) => x.id === id);
  const active = byId(s.activeServerId);
  if (active) {
    const models = s.discoveredModels[active.id] ?? [];
    const model = models.find((m) => m.id === s.activeRemoteTextModelId) ?? models[0];
    if (model) return { server: active, model };
  }
  for (const server of s.servers) {
    const model = (s.discoveredModels[server.id] ?? [])[0];
    if (model) return { server, model };
  }
  return null;
}

/** The chat up to (not including) the given reply: user and assistant turns only, the latest few. */
export function historyBefore(messages: Message[], replyId: string): Message[] {
  const at = messages.findIndex((m) => m.id === replyId);
  const before = (at < 0 ? messages : messages.slice(0, at)).filter((m) => !m.isSystemInfo && (m.role === 'user' || m.role === 'assistant') && m.content.trim());
  const kept = before.slice(-MAX_HISTORY);
  if (!kept.length || kept[kept.length - 1].role !== 'user') throw new Error('There is no question before this reply to ask again.');
  return kept;
}

export const labelled = (modelName: string, text: string): string => `Answer from ${modelName}:\n\n${text.trim()}`;

/** Asks the stronger model and adds its answer to the chat. Returns the model name. */
export async function askStronger(conversationId: string, replyId: string): Promise<string> {
  const { useRemoteServerStore, useChatStore } = require('../stores') as typeof import('../stores');
  const target = pickStrongerTarget(useRemoteServerStore.getState());
  if (!target) throw new Error('Add a remote server with a model in Settings first. Atlantis then asks it hard questions for you.');
  const chat = useChatStore.getState().conversations.find((c) => c.id === conversationId);
  if (!chat) throw new Error('This chat is no longer open.');
  const history = historyBefore(chat.messages, replyId);
  const { getApiKeyImpl } = require('../services/remoteServerManagerUtils') as typeof import('../services/remoteServerManagerUtils');
  const { createOpenAIProvider } = require('../services/providers/openAICompatibleProvider') as typeof import('../services/providers/openAICompatibleProvider');
  const apiKey = await getApiKeyImpl(target.server.id);
  const provider = createOpenAIProvider(target.server.id, target.server.endpoint, { apiKey: apiKey || undefined, modelId: target.model.id });
  const text = await new Promise<string>((resolve, reject) => {
    let out = '';
    const timer = setTimeout(() => { provider.stopGeneration?.(); reject(new Error(`${target.model.name} did not answer in time.`)); }, TIMEOUT_MS);
    provider.generate(history, { enableThinking: false }, {
      onToken: (t) => { out += t; },
      onComplete: () => { clearTimeout(timer); resolve(out); },
      onError: (e) => { clearTimeout(timer); reject(e); },
    }).catch((e: unknown) => { clearTimeout(timer); reject(e); });
  });
  if (!text.trim()) throw new Error(`${target.model.name} sent an empty answer.`);
  useChatStore.getState().addMessage(conversationId, { role: 'assistant', content: labelled(target.model.name, text) });
  return target.model.name;
}

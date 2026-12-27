/**
 * Remote Server Manager — utilities extracted to keep remoteServerManager.ts under 350 lines.
 * Keychain helpers, capability detectors, provider creation, and long methods.
 */
import * as Keychain from 'react-native-keychain';
import type { RemoteServer } from '../types';
import { useRemoteServerStore } from '../stores/remoteServerStore';
import { createOpenAIProvider, OpenAICompatibleProvider } from './providers/openAICompatibleProvider';
import { providerRegistry } from './providers/registry';
import logger from '../utils/logger';
import { fetchModelsFromServer } from '../stores/remoteServerHelpers';
import { safeEndpointForLog } from './httpClientUtils';

const KEYCHAIN_SERVICE = 'ai.offgridmobile.servers';

/** Which remote servers are known to have a stored key, so skill gates can read readiness without waiting. */
const serverKeyPresence = new Map<string, boolean>();

/** True when the last keychain read or write confirmed a saved API key for this server. Unknown counts as false. */
export function serverHasStoredApiKey(serverId: string): boolean {
  return serverKeyPresence.get(serverId) === true;
}

// ---------------------------------------------------------------------------
// Keychain helpers
// ---------------------------------------------------------------------------

export async function storeApiKeyImpl(serverId: string, apiKey: string): Promise<void> {
  try {
    serverKeyPresence.set(serverId, apiKey.trim().length > 0);
    await Keychain.setGenericPassword(
      `server_${serverId}`,
      apiKey,
      {
        service: `${KEYCHAIN_SERVICE}.${serverId}`,
        accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED,
      }
    );
    logger.log('[RemoteServerManager] API key stored for server:', serverId);
  } catch (error) {
    logger.error('[RemoteServerManager] Failed to store API key:', error);
    throw error;
  }
}

export async function getApiKeyImpl(serverId: string): Promise<string | null> {
  try {
    const credentials = await Keychain.getGenericPassword({
      service: `${KEYCHAIN_SERVICE}.${serverId}`,
    });
    serverKeyPresence.set(serverId, !!(credentials && credentials.password));
    return credentials ? credentials.password : null;
  } catch (error) {
    serverKeyPresence.set(serverId, false);
    logger.error('[RemoteServerManager] Failed to get API key:', error);
    return null;
  }
}

export async function removeApiKeyImpl(serverId: string): Promise<void> {
  serverKeyPresence.set(serverId, false);
  try {
    await Keychain.resetGenericPassword({ service: `${KEYCHAIN_SERVICE}.${serverId}` });
    logger.log('[RemoteServerManager] API key removed for server:', serverId);
  } catch (error) {
    logger.error('[RemoteServerManager] Failed to remove API key:', error);
  }
}

// ---------------------------------------------------------------------------
// Capability detectors (pure)
// ---------------------------------------------------------------------------

// The pure capability detectors live in utils/remoteCapabilityDetect so the store layer can import
// them without depending on this (store-touching) service — that was a cycle. Re-exported here.
export { detectVisionCapability, detectToolCallingCapability } from '../utils/remoteCapabilityDetect';

// ---------------------------------------------------------------------------
// Provider creation
// ---------------------------------------------------------------------------

export async function createProviderForServerImpl(server: RemoteServer): Promise<void> {
  const apiKey = await getApiKeyImpl(server.id);
  logger.log('[RemoteServerManager] createProvider:', server.name, '| endpoint:', safeEndpointForLog(server.endpoint), '| hasApiKey:', !!apiKey);
  const provider = createOpenAIProvider(server.id, server.endpoint, { apiKey: apiKey || undefined });
  providerRegistry.registerProvider(server.id, provider);
}

// ---------------------------------------------------------------------------
// Active model setters
// ---------------------------------------------------------------------------

export async function setActiveRemoteTextModelImpl(
  serverId: string,
  modelId: string,
): Promise<void> {
  const store = useRemoteServerStore.getState();
  logger.log('[RemoteServerManager] setActiveRemoteTextModel called:', { serverId, modelId });

  let provider = providerRegistry.getProvider(serverId);
  if (!provider) {
    const server = store.getServerById(serverId);
    if (server) {
      logger.log('[RemoteServerManager] Creating provider for server:', serverId, safeEndpointForLog(server.endpoint));
      await createProviderForServerImpl(server);
      provider = providerRegistry.getProvider(serverId);
    }
  }

  if (provider) {
    logger.log('[RemoteServerManager] Loading model on provider:', modelId);
    await provider.loadModel(modelId);
    // Apply authoritative vision capability from discovery results
    const discoveredModel = store.getModelById?.(serverId, modelId) ?? null;
    if (discoveredModel && provider instanceof OpenAICompatibleProvider) {
      provider.updateCapabilities({
        supportsVision: discoveredModel.capabilities.supportsVision,
        supportsThinking: discoveredModel.capabilities.supportsThinking,
        acceptsThinkingKwarg: discoveredModel.capabilities.acceptsThinkingKwarg,
      });
      logger.log('[RemoteServerManager] Applied discovered capabilities for', modelId, '— supportsVision:', discoveredModel.capabilities.supportsVision, 'supportsThinking:', discoveredModel.capabilities.supportsThinking, 'acceptsThinkingKwarg:', discoveredModel.capabilities.acceptsThinkingKwarg);
    }
    const ready = await provider.isReady();
    if (!ready) {
      logger.warn('[RemoteServerManager] Provider is not ready for server:', serverId);
      return;
    }
    // Commit selection only after the provider/model is ready. If creation or load
    // fails, the previous selection remains valid instead of leaving stale IDs.
    store.setActiveServerId(serverId);
    store.setActiveRemoteTextModelId(modelId);
    store.setActiveRemoteImageModelId(null);
    providerRegistry.setActiveProvider(serverId);
    logger.log('[RemoteServerManager] Provider ready:', ready);
  } else {
    logger.warn('[RemoteServerManager] Could not create provider for server:', serverId);
    return;
  }

  logger.log('[RemoteServerManager] Active remote text model set:', serverId, modelId);
}

export async function setActiveRemoteImageModelImpl(
  serverId: string,
  modelId: string,
): Promise<void> {
  // A remote "vision model" is a VLM on the normal text/chat route; there is no
  // separate remote image-generation provider. Keep this legacy API as an alias
  // so older UI call sites cannot mutate the provider to a second hidden model.
  await setActiveRemoteTextModelImpl(serverId, modelId);
  const store = useRemoteServerStore.getState();
  const provider = providerRegistry.getProvider(serverId);
  // Keep the legacy UI projection for compatibility, but only after the shared
  // text/VLM provider is actually ready. It is not persisted and never drives
  // a second provider selection.
  if (provider && await provider.isReady()) {
    store.setActiveRemoteImageModelId(modelId);
  }
  logger.log('[RemoteServerManager] Remote vision selection routed through text model:', serverId, modelId);
}

// ---------------------------------------------------------------------------
// Bulk initialization
// ---------------------------------------------------------------------------

export async function initializeProvidersImpl(
  getServers: () => RemoteServer[],
): Promise<void> {
  const servers = getServers();
  const store = useRemoteServerStore.getState();
  logger.log('[RemoteServerManager] Initializing providers for', servers.length, 'servers');

  for (const server of servers) {
    try {
      await createProviderForServerImpl(server);
      // Re-discover models on startup to refresh capability data from the server
      // (persisted data may be stale if models were added/removed while offline)
      try {
        const apiKey = await getApiKeyImpl(server.id);
        const models = await fetchModelsFromServer({ ...server, apiKey: apiKey || undefined });
        store.setDiscoveredModels(server.id, models);
        logger.log('[RemoteServerManager] Discovered', models.length, 'models for', server.name);
      } catch (discoverError) {
        logger.warn('[RemoteServerManager] Failed to discover models for', server.name, discoverError);
      }
    } catch (error) {
      logger.error('[RemoteServerManager] Failed to initialize provider for', server.name, error);
    }
  }

  // Restore active remote model selection if persisted.
  // Re-read from the store to detect if the user already made a different
  // selection while we were fetching models in the background.
  const currentStore = useRemoteServerStore.getState();
  const activeServerId = currentStore.activeServerId;
  const activeRemoteTextModelId = currentStore.activeRemoteTextModelId;

  if (activeServerId && activeRemoteTextModelId) {
    logger.log('[RemoteServerManager] Restoring active remote model:', activeRemoteTextModelId, 'on server:', activeServerId);
    try {
      await setActiveRemoteTextModelImpl(activeServerId, activeRemoteTextModelId);
      logger.log('[RemoteServerManager] Successfully restored remote model selection');
    } catch (error) {
      logger.error('[RemoteServerManager] Failed to restore remote model selection:', error);
    }
  }
}


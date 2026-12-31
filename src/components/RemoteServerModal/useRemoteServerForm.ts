import { logIgnored } from '../../utils/logIgnored';
import { uniqueName } from '../../utils/uniqueName';
import { useState, useCallback, useEffect } from 'react';
import { remoteServerManager } from '../../services/remoteServerManager';
import { useRemoteServerStore } from '../../stores';
import { RemoteServer, RemoteModel } from '../../types';
import { isPrivateNetworkEndpoint } from '../../services/httpClient';
import { hostedProviderForEndpoint } from '../../services/remoteServerKeys';
import { AlertState, initialAlertState, showAlert } from '../CustomAlert';

interface FormOptions {
  server?: RemoteServer;
  visible: boolean;
  onSave?: (server: RemoteServer) => void;
  onClose: () => void;
}

/** True for a valid URL that is not on the person's own network, so it needs an API key. */
function isPublicEndpoint(value: string): boolean {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
    return !isPrivateNetworkEndpoint(value.trim());
  } catch {
    return false;
  }
}

export function useRemoteServerForm({ server, visible, onSave, onClose }: FormOptions) {
  const [name, setName] = useState('');
  const [endpoint, setEndpoint] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [discoveredModels, setDiscoveredModels] = useState<RemoteModel[]>([]);
  const [alertState, setAlertState] = useState<AlertState>(initialAlertState);

  // Initialize form when editing existing server
  useEffect(() => {
    let cancelled = false;
    if (server) {
      setName(server.name);
      setEndpoint(server.endpoint);
      setNotes(server.notes || '');
      // Load existing API key from keychain so user can see it's set
      remoteServerManager.getApiKey(server.id).then((key) => {
        if (!cancelled) setApiKey(key || '');
      }).catch(() => { if (!cancelled) setApiKey(''); });
    } else {
      // Reset form for new server
      setName('');
      setEndpoint('');
      setApiKey('');
      setNotes('');
    }
    setErrors({});
    setTestResult(null);
    setDiscoveredModels([]);
    return () => { cancelled = true; };
  }, [server, visible]);

  const validateForm = useCallback((): boolean => {
    const newErrors: Record<string, string> = {};
    if (!name.trim()) {
      newErrors.name = 'Server name is required';
    }
    if (endpoint.trim()) {
      try {
        // Validate URL format by parsing it - constructor throws on invalid URLs
        const url = new URL(endpoint.trim());
        // Plain http to a server outside your own network would send the API key and every message readable by anyone on the way.
        if (url.protocol === 'http:' && !isPrivateNetworkEndpoint(endpoint.trim())) {
          newErrors.endpoint = 'Use https:// for a server outside your own network.';
        }
      } catch {
        newErrors.endpoint = 'Invalid URL format';
      }
      const hosted = hostedProviderForEndpoint(endpoint);
      if (isPublicEndpoint(endpoint) && !apiKey.trim()) {
        newErrors.apiKey = hosted
          ? `Enter the ${hosted.name} API key. It is required for this hosted provider.`
          : 'Enter the API key for this server. Any server outside your own network needs its API key.';
      }
    } else {
      newErrors.endpoint = 'Endpoint URL is required';
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }, [name, endpoint, apiKey]);

  const handleTestConnection = useCallback(async () => {
    if (!validateForm()) return;
    setIsTesting(true);
    setTestResult(null);
    setDiscoveredModels([]);
    try {
      const result = await remoteServerManager.testConnectionByEndpoint(endpoint, apiKey || undefined);
      if (result.success) {
        const resolvedUrl = `${endpoint.replace(/\/+$/, '')}/v1/models`;
        setTestResult({ success: true, message: `Connected (${result.latency}ms)\n${resolvedUrl}` });
        if (result.models && result.models.length > 0) {
          setDiscoveredModels(result.models);
        }
      } else {
        const triedUrl = `${endpoint.replace(/\/+$/, '')}/v1/models`;
        setTestResult({ success: false, message: `${result.error || 'Connection failed'}\nTried: ${triedUrl}` });
      }
    } catch (error) {
      setTestResult({ success: false, message: error instanceof Error ? error.message : 'Unknown error' });
    } finally {
      setIsTesting(false);
    }
  }, [endpoint, apiKey, validateForm]);

  const saveServer = useCallback(async () => {
    try {
      if (server) {
        await remoteServerManager.updateServer(server.id, { name, endpoint, notes, apiKey });
        if (discoveredModels.length > 0) {
          useRemoteServerStore.getState().setDiscoveredModels(server.id, discoveredModels);
        }
        onSave?.(server);
      } else {
        const newServer = await remoteServerManager.addServer({
          name: uniqueName(name, (useRemoteServerStore.getState().servers ?? []).map((s) => s.name)), endpoint, providerType: 'openai-compatible', notes: notes || undefined, apiKey: apiKey || undefined,
        });
        if (discoveredModels.length > 0) {
          useRemoteServerStore.getState().setDiscoveredModels(newServer.id, discoveredModels);
        }
        // Silently probe health so status shows immediately instead of "Unknown"
        remoteServerManager.testConnection(newServer.id).catch(logIgnored('remoteServerManager.testConnection(newServer.id)'));
        onSave?.(newServer);
      }
      onClose();
    } catch (error) {
      setAlertState(showAlert('Error', error instanceof Error ? error.message : 'Failed to save server'));
    }
  }, [server, name, endpoint, apiKey, notes, discoveredModels, onSave, onClose]);

  const handleSave = useCallback(async () => {
    if (!validateForm()) return;
    // Plain http to a server outside your own network would send the API key and every message readable by anyone on the way.
    if (endpoint && /^http:\/\//i.test(endpoint.trim()) && !isPrivateNetworkEndpoint(endpoint.trim())) {
      setAlertState(showAlert('Use https', 'This server is not on your own network, so Atlantis only connects with https://. Change the address to start with https://, or use a server on your home network.'));
      return;
    }
    // Warn if connecting to public internet
    if (endpoint && !isPrivateNetworkEndpoint(endpoint)) {
      setAlertState(showAlert(
        'Public Network Warning',
        'This endpoint appears to be on the public internet. Your data will be sent to a remote server. Continue?',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Continue', onPress: () => saveServer() },
        ]
      ));
    } else {
      saveServer();
    }

  }, [validateForm, endpoint, saveServer]);

  return {
    name, setName,
    endpoint, setEndpoint,
    apiKey, setApiKey,
    notes, setNotes,
    errors,
    isTesting,
    testResult,
    discoveredModels,
    keyProvider: hostedProviderForEndpoint(endpoint),
    requiresApiKey: isPublicEndpoint(endpoint),
    handleTestConnection,
    handleSave,
    isPublicNetwork: !!(endpoint && !isPrivateNetworkEndpoint(endpoint)),
    alertState,
    dismissAlert: () => setAlertState(initialAlertState),
  };
}

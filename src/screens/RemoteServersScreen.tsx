import { logIgnored } from '../utils/logIgnored';
/**
 * Remote Servers Settings Screen
 *
 * Manage connections to remote LLM servers (Ollama, LM Studio, etc.)
 */

import React, { useState, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useWideLayout } from '../hooks/useWideLayout';
import Icon from 'react-native-vector-icons/Feather';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme, useThemedStyles } from '../theme';
import { useRemoteServerStore } from '../stores';
import { RemoteServerModal } from '../components/RemoteServerModal';
import { RootStackParamList } from '../navigation/types';
import { remoteServerManager } from '../services/remoteServerManager';
import { discoverLANServers } from '../services/networkDiscovery';
import { CustomAlert, AlertState, initialAlertState, showAlert } from '../components/CustomAlert';
import { createStyles } from './RemoteServersScreen.styles';
import { CLOUD_PROVIDER_KEY_PAGES } from '../services/remoteServerKeys';
import { ConnectButton } from '../connect/ConnectButton';

export { CLOUD_PROVIDER_KEY_PAGES };
type NavigationProp = NativeStackNavigationProp<RootStackParamList, 'RemoteServers'>;

export const RemoteServersScreen: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const wide = useWideLayout(1100);
  const navigation = useNavigation<NavigationProp>();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const { servers, serverHealth, activeServerId, setActiveServerId } = useRemoteServerStore();
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingServer, setEditingServer] = useState<typeof servers[0] | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [alertState, setAlertState] = useState<AlertState>(initialAlertState);

  // Auto-check all server statuses when screen opens
  // Tests the servers the screen opened with; servers added later are tested when they are saved.
  const [initialServers] = useState(servers);
  useEffect(() => {
    initialServers.forEach(server => {
      remoteServerManager.testConnection(server.id).catch(logIgnored('remoteServerManager.testConnection(server.id)'));
    });

  }, [initialServers]);

  const handleTestServer = useCallback(async (serverId: string) => {
    setTestingId(serverId);
    try {
      const result = await remoteServerManager.testConnection(serverId);
      if (result.success) {
        setAlertState(showAlert('Success', `Connected successfully (${result.latency}ms)`));
      } else {
        setAlertState(showAlert('Connection Failed', result.error || 'Unknown error'));
      }
    } catch (error) {
      setAlertState(showAlert('Error', error instanceof Error ? error.message : 'Unknown error'));
    } finally {
      setTestingId(null);
    }
  }, []);

  const handleScanNetwork = useCallback(async () => {
    setIsScanning(true);
    try {
      const discovered = await discoverLANServers();
      if (discovered.length === 0) {
        setAlertState(showAlert(
          'No Servers Found',
          'No LLM servers were found on your local network. Start Ollama or LM Studio on a computer on the same Wi-Fi.',
          [
            { text: 'Dismiss', style: 'cancel' },
          ],
        ));
        return;
      }
      const existingEndpoints = new Set(servers.map(s => s.endpoint));
      const newServers = discovered.filter(d => !existingEndpoints.has(d.endpoint));
      if (newServers.length === 0) {
        setAlertState(showAlert('Already Added', 'All discovered servers are already in your list.'));
        return;
      }
      const added = await Promise.all(
        newServers.map(d =>
          remoteServerManager.addServer({
            name: d.name,
            endpoint: d.endpoint,
            providerType: 'openai-compatible',
          })
        )
      );
      added.forEach(s => remoteServerManager.testConnection(s.id).catch(logIgnored('added.forEach(s => remoteServerManager.testConnection(s.id)')));
      setAlertState(showAlert('Discovery Complete', `Added ${newServers.length} server${newServers.length > 1 ? 's' : ''}.`));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      setAlertState(showAlert('Scan Failed', message));
    } finally {
      setIsScanning(false);
    }
  }, [servers]);

  const handleDeleteServer = useCallback((server: typeof servers[0]) => {
    setAlertState(showAlert(
      'Delete Server',
      `Are you sure you want to delete "${server.name}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            if (activeServerId === server.id) setActiveServerId(null);
            await remoteServerManager.removeServer(server.id);
          },
        },
      ]
    ));
  }, [activeServerId, setActiveServerId]);

  return (
    <SafeAreaView style={styles.container} edges={embedded ? [] : ['top']}>
      {!embedded && (
        <View style={styles.header}>
          <TouchableOpacity testID="remote-servers-back" accessibilityRole="button" accessibilityLabel="Go back" style={styles.backButton} onPress={() => navigation.goBack()}>
            <Icon name="chevron-left" size={24} color={theme.colors.text} />
          </TouchableOpacity>
          <Text style={styles.title} accessibilityRole="header">Remote Servers</Text>
          <ConnectButton />
        </View>
      )}

      <ScrollView style={styles.scrollView} contentContainerStyle={[styles.content, wide.column]}>
        {servers.length === 0 ? (
          <View style={styles.emptyState}>
            <View style={styles.emptyIcon}>
              <Icon name="wifi" size={32} color={theme.colors.textMuted} />
            </View>
            <Text style={styles.emptyTitle}>No Remote Servers</Text>
            <Text style={styles.emptyText}>
              Connect to Ollama, LM Studio, or other LLM servers on your network
            </Text>
            <Text style={styles.emptyText}>
              Hosted providers such as OpenAI, Groq and OpenRouter also work. Add their API key in the server form; they cannot connect without it.
            </Text>
            <TouchableOpacity testID="remote-add-button" accessibilityRole="button" accessibilityLabel="Add Server" style={styles.addButton} onPress={() => setShowAddModal(true)}>
              <Icon name="plus" size={20} color={theme.colors.background} />
              <Text style={styles.addButtonText}>Add Server</Text>
            </TouchableOpacity>
            <TouchableOpacity testID="remote-scan-button" accessibilityRole="button" accessibilityLabel="Scan Network" accessibilityState={{ disabled: isScanning, busy: isScanning }} style={styles.scanButton} onPress={handleScanNetwork} disabled={isScanning}>
              {isScanning ? (
                <ActivityIndicator size="small" color={theme.colors.text} />
              ) : (
                <Icon name="wifi" size={20} color={theme.colors.text} />
              )}
              <Text style={styles.scanButtonText}>{isScanning ? 'Scanning…' : 'Scan Network'}</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {servers.map((server) => {
              const isTesting = testingId === server.id;
              const health = serverHealth[server.id];

              let statusColor = styles.statusDotUnknown;
              if (health?.isHealthy === true) statusColor = styles.statusDotActive;
              else if (health?.isHealthy === false) statusColor = styles.statusDotInactive;

              let statusText = 'Unknown';
              if (isTesting) statusText = 'Testing…';
              else if (health?.isHealthy === true) statusText = 'Connected';
              else if (health?.isHealthy === false) statusText = 'Offline';

              return (
                <View key={server.id} style={styles.serverItem}>
                  <View style={styles.serverHeader}>
                    <View style={styles.serverInfo}>
                      <Text style={styles.serverName}>{server.name}</Text>
                      <Text style={styles.serverEndpoint}>{server.endpoint}</Text>
                    </View>
                  </View>

                  <View style={styles.statusContainer}>
                    <View style={[styles.statusDot, statusColor]} />
                    <Text style={styles.statusText}>{statusText}</Text>
                  </View>

                  <View style={styles.serverActions}>
                    <TouchableOpacity
                      testID={`remote-test-${server.id}`}
                      accessibilityRole="button"
                      accessibilityLabel={`Test connection to ${server.name}`}
                      style={styles.actionButton}
                      onPress={() => handleTestServer(server.id)}
                      disabled={isTesting}
                      accessibilityState={{ disabled: isTesting, busy: isTesting }}
                    >
                      {isTesting ? (
                        <ActivityIndicator size="small" color={theme.colors.text} />
                      ) : (
                        <>
                          <Icon name="refresh-cw" size={16} color={theme.colors.text} />
                          <Text style={styles.actionButtonText}>Test</Text>
                        </>
                      )}
                    </TouchableOpacity>
                    <TouchableOpacity
                      testID={`remote-edit-${server.id}`}
                      accessibilityRole="button"
                      accessibilityLabel={`Edit ${server.name}`}
                      style={styles.actionButton}
                      onPress={() => setEditingServer(server)}
                    >
                      <Icon name="edit-2" size={16} color={theme.colors.text} />
                      <Text style={styles.actionButtonText}>Edit</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      testID={`remote-delete-${server.id}`}
                      accessibilityRole="button"
                      accessibilityLabel={`Delete ${server.name}`}
                      style={[styles.actionButton, styles.deleteButton]}
                      onPress={() => handleDeleteServer(server)}
                    >
                      <Icon name="trash-2" size={16} color={theme.colors.error} />
                      <Text style={[styles.actionButtonText, styles.deleteButtonText]}>Delete</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}

            <TouchableOpacity testID="remote-add-another-button" accessibilityRole="button" accessibilityLabel="Add Another Server" style={styles.addButton} onPress={() => setShowAddModal(true)}>
              <Icon name="plus" size={20} color={theme.colors.background} />
              <Text style={styles.addButtonText}>Add Another Server</Text>
            </TouchableOpacity>
            <TouchableOpacity testID="remote-scan-another-button" accessibilityRole="button" accessibilityLabel="Scan Network" accessibilityState={{ disabled: isScanning, busy: isScanning }} style={styles.scanButton} onPress={handleScanNetwork} disabled={isScanning}>
              {isScanning ? (
                <ActivityIndicator size="small" color={theme.colors.text} />
              ) : (
                <Icon name="wifi" size={20} color={theme.colors.text} />
              )}
              <Text style={styles.scanButtonText}>{isScanning ? 'Scanning…' : 'Scan Network'}</Text>
            </TouchableOpacity>
          </>
        )}

        <View style={styles.infoCard} testID="remote-cloud-keys">
          <Text style={styles.infoTitle}>API keys for hosted providers</Text>
          <Text style={styles.infoText}>
            Local servers (Ollama, LM Studio) need no key. Hosted providers need their API key in the server form before they can connect.
          </Text>
          {CLOUD_PROVIDER_KEY_PAGES.map((provider) => (
            <TouchableOpacity
              key={provider.id}
              testID={`remote-cloud-key-${provider.id}`}
              accessibilityRole="link"
              accessibilityLabel={`Get an ${provider.name} API key`}
              style={styles.providerKeyLink}
              onPress={() => { void Linking.openURL(provider.url).catch(() => undefined); }}
            >
              <Icon name="key" size={16} color={theme.colors.primary} />
              <Text style={styles.providerKeyLinkText}>{provider.name} API key</Text>
              <Icon name="external-link" size={14} color={theme.colors.primary} />
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>About Remote Servers</Text>
          <Text style={styles.infoText}>
            Connect to LLM servers running on your local network, such as Ollama or LM Studio.{'\n\n'}
            Make sure your server is running and accessible from your device. For security, only connect to servers on trusted networks.
          </Text>
        </View>
      </ScrollView>

      <RemoteServerModal
        visible={showAddModal || !!editingServer}
        onClose={() => {
          setShowAddModal(false);
          setEditingServer(null);
        }}
        server={editingServer || undefined}
        onSave={() => {
          setShowAddModal(false);
          setEditingServer(null);
        }}
      />

      <CustomAlert
        {...alertState}
        onClose={() => setAlertState(initialAlertState)}
      />
    </SafeAreaView>
  );
};
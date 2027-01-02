/**
 * Remote Server Configuration Modal
 *
 * Modal for adding and editing remote LLM server configurations.
 */

import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Linking,
} from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../../theme';
import { AppSheet } from '../AppSheet';
import { CustomAlert } from '../CustomAlert';
import { RemoteServer } from '../../types';
import { createStyles } from './styles';
import { useRemoteServerForm } from './useRemoteServerForm';

interface RemoteServerModalProps {
  visible: boolean;
  onClose: () => void;
  server?: RemoteServer; // For editing existing server
  onSave?: (server: RemoteServer) => void;
}

interface TestResultSectionProps {
  testResult: { success: boolean; message: string } | null;
  discoveredModels: Array<{ id: string; name: string }>;
  styles: ReturnType<typeof createStyles>;
}

type FormKeyProvider = ReturnType<typeof useRemoteServerForm>['keyProvider'];

interface ApiKeyFieldProps {
  apiKey: string;
  onChange: (value: string) => void;
  show: boolean;
  onToggle: () => void;
  error?: string;
  provider: FormKeyProvider;
  requiresApiKey: boolean;
  theme: ReturnType<typeof useTheme>;
  styles: ReturnType<typeof createStyles>;
}

const ApiKeyField: React.FC<ApiKeyFieldProps> = ({ apiKey, onChange, show, onToggle, error, provider, requiresApiKey, theme, styles }) => (
  <>
    <Text style={styles.label}>API Key{requiresApiKey ? ' (required)' : ' (optional for local servers)'}</Text>
    <View style={styles.apiKeyContainer}>
      <TextInput
        testID="remote-api-key-input"
        accessibilityLabel="API key"
        style={[styles.input, styles.apiKeyInput, error && styles.inputError]}
        placeholder="sk-..."
        placeholderTextColor={theme.colors.textMuted}
        value={apiKey}
        onChangeText={onChange}
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry={!show}
      />
      <TouchableOpacity
        style={styles.apiKeyToggle}
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={show ? 'Hide the key' : 'Show the key'}
      >
        <Icon name={show ? 'eye-off' : 'eye'} size={18} color={theme.colors.textMuted} />
      </TouchableOpacity>
    </View>
    {!!error && <Text testID="remote-api-key-error" style={styles.errorText}>{error}</Text>}
    {provider ? (
      <View style={styles.keyHelp}>
        <Text style={styles.helperText}>{provider.name} is a hosted provider. It cannot connect without its API key.</Text>
        <TouchableOpacity
          testID="remote-api-key-link"
          accessibilityRole="link"
          accessibilityLabel={`Get a ${provider.name} API key`}
          style={styles.keyLink}
          onPress={() => { void Linking.openURL(provider.url).catch(() => undefined); }}
        >
          <Icon name="external-link" size={14} color={theme.colors.primary} />
          <Text style={styles.keyLinkText}>Get {provider.name} API key</Text>
        </TouchableOpacity>
      </View>
    ) : requiresApiKey ? (
      <Text style={styles.helperText}>
        This server is outside your own network, so it needs its API key here. Use the key page from the server's provider.
      </Text>
    ) : (
      <Text style={styles.helperText}>
        Local servers on your own network need no key. Hosted providers such as OpenAI, Groq or OpenRouter need their API key here.
      </Text>
    )}
  </>
);

const TestResultSection: React.FC<TestResultSectionProps> = ({ testResult, discoveredModels, styles }) => (
  <>
    {testResult && (
      <View style={styles.statusContainer}>
        <View style={[styles.statusDot, testResult.success ? styles.statusDotSuccess : styles.statusDotError]} />
        <Text style={styles.statusText}>{testResult.message}</Text>
      </View>
    )}
    {discoveredModels.length > 0 && (
      <View style={styles.modelList}>
        <Text style={styles.sectionHeader}>Discovered Models</Text>
        <ScrollView keyboardShouldPersistTaps="handled" style={styles.modelScroll} nestedScrollEnabled>
          {discoveredModels.map((model) => (
            <View key={model.id} style={styles.modelItem}>
              <Text style={styles.modelName}>{model.name}</Text>
            </View>
          ))}
        </ScrollView>
      </View>
    )}
  </>
);

export const RemoteServerModal: React.FC<RemoteServerModalProps> = ({
  visible,
  onClose,
  server,
  onSave,
}) => {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  const [showApiKey, setShowApiKey] = useState(false);

  const {
    name, setName,
    endpoint, setEndpoint,
    apiKey, setApiKey,
    notes, setNotes,
    errors,
    isTesting,
    testResult,
    discoveredModels,
    keyProvider,
    requiresApiKey,
    handleTestConnection,
    handleSave,
    isPublicNetwork,
    alertState,
    dismissAlert,
  } = useRemoteServerForm({ server, visible, onSave, onClose });

  const handleDonePress = () => {
    if (testResult?.success) {
      handleSave();
      return;
    }
    onClose();
  };

  return (
    <AppSheet
      visible={visible}
      onClose={onClose}
      onHeaderClosePress={handleDonePress}
      title={server ? 'Edit Server' : 'Add Remote Server'}
      closeLabel="Done"
      snapPoints={['80%']}
      enableDynamicSizing
    >
      <ScrollView keyboardShouldPersistTaps="handled" style={styles.container} contentContainerStyle={styles.content}>
        <Text style={styles.label}>Server Name</Text>
        <TextInput
          style={[styles.input, errors.name && styles.inputError]}
          placeholder="e.g., My laptop"
          placeholderTextColor={theme.colors.textMuted}
          value={name}
          onChangeText={setName}
          autoCapitalize="words"
          accessibilityLabel="Server name"
        />
        {errors.name && <Text style={styles.errorText}>{errors.name}</Text>}

        <Text style={styles.label}>Endpoint URL</Text>
        <TextInput
          style={[styles.input, errors.endpoint && styles.inputError]}
          placeholder="https://server.example:7878"
          placeholderTextColor={theme.colors.textMuted}
          value={endpoint}
          onChangeText={setEndpoint}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          accessibilityLabel="Endpoint URL"
        />
        {errors.endpoint && <Text style={styles.errorText}>{errors.endpoint}</Text>}
        {isPublicNetwork && (
          <View style={styles.warningContainer}>
            <Icon name="alert-triangle" size={16} color={theme.colors.error} />
            <Text style={styles.warningText}>
              This endpoint is on the public internet. Your data will be sent to a remote server.
            </Text>
          </View>
        )}
        <Text style={styles.helperText}>
          {endpoint.trim()
            ? `Will connect to: ${endpoint.trim().replace(/\/+$/, '')}/v1/models`
            : 'Enter the base URL - /v1/models will be appended automatically'}
        </Text>

        <ApiKeyField
          apiKey={apiKey}
          onChange={setApiKey}
          show={showApiKey}
          onToggle={() => setShowApiKey((v) => !v)}
          error={errors.apiKey}
          provider={keyProvider}
          requiresApiKey={requiresApiKey}
          theme={theme}
          styles={styles}
        />

        <Text style={styles.label}>Notes (Optional)</Text>
        <TextInput
          style={[styles.input, styles.notesInput]}
          placeholder="Add notes about this server..."
          placeholderTextColor={theme.colors.textMuted}
          value={notes}
          onChangeText={setNotes}
          multiline
          numberOfLines={3}
          accessibilityLabel="Notes about this server (optional)"
        />

        <TestResultSection testResult={testResult} discoveredModels={discoveredModels} styles={styles} />
        {!testResult?.success && (
          <Text style={styles.helperText}>
            Test connection first to enable {server ? 'Update Server' : 'Add Server'}.
          </Text>
        )}

        <View style={styles.buttonRow}>
          <TouchableOpacity
            style={[styles.testButton, isTesting && styles.testButtonDisabled]}
            onPress={handleTestConnection}
            disabled={isTesting}
            accessibilityRole="button"
            accessibilityLabel="Test connection"
            accessibilityState={{ disabled: isTesting, busy: isTesting }}
          >
            {isTesting ? (
              <ActivityIndicator size="small" color={theme.colors.background} />
            ) : (
              <Text style={[styles.testButtonText, isTesting && styles.testButtonTextDisabled]}>
                Test Connection
              </Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.saveButton, !testResult?.success && styles.saveButtonDisabled]}
            onPress={handleSave}
            disabled={!testResult?.success}
            accessibilityRole="button"
            accessibilityLabel={server ? 'Update server' : 'Add server'}
            accessibilityState={{ disabled: !testResult?.success }}
          >
            <Text style={[styles.saveButtonText, !testResult?.success && styles.saveButtonTextDisabled]}>
              {server ? 'Update Server' : 'Add Server'}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      <CustomAlert {...alertState} onClose={dismissAlert} />
    </AppSheet>
  );
};

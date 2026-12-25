/**
 * Settings screen for where Atlantis keeps remembered facts (Hermes Agent style memory providers): on this device,
 * Mem0, Supermemory, or a custom HTTP memory server. API keys are kept in the device keychain, never in plain storage.
 */
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { Button } from '../components/Button';
import {
  MEMORY_PROVIDERS, saveMemoryProviderKey, useMemoryProviderSettings, type MemoryProviderId,
} from '../memory/memoryProviders';

/** Settings screen for the external memory provider. */
export const MemoryProviderScreen: React.FC = () => {
  const { colors } = useTheme();
  const provider = useMemoryProviderSettings((s) => s.provider);
  const savedUserId = useMemoryProviderSettings((s) => s.userId);
  const savedCustomUrl = useMemoryProviderSettings((s) => s.customUrl);
  const keys = useMemoryProviderSettings((s) => s.keys);
  const [userId, setUserIdDraft] = useState(savedUserId);
  const [customUrl, setCustomUrlDraft] = useState(savedCustomUrl);
  const [keyInput, setKeyInput] = useState('');
  const [note, setNote] = useState('');
  const info = MEMORY_PROVIDERS.find((p) => p.id === provider) ?? MEMORY_PROVIDERS[0];
  const savedKey = (keys[provider] ?? '').length > 0;

  useEffect(() => {
    void useMemoryProviderSettings.getState().loadSecureKeys();
  }, []);

  const choose = (id: MemoryProviderId) => {
    useMemoryProviderSettings.getState().setProvider(id);
    setKeyInput('');
    setNote('');
  };

  const save = async () => {
    setNote('');
    const url = customUrl.trim();
    if (provider === 'custom' && !/^https?:\/\//i.test(url)) {
      setNote('Set the custom memory URL, starting with http:// or https://.');
      return;
    }
    try {
      useMemoryProviderSettings.getState().setUserId(userId);
      useMemoryProviderSettings.getState().setCustomUrl(url);
      if (provider !== 'local' && keyInput.trim()) await saveMemoryProviderKey(provider, keyInput);
      setKeyInput('');
      setNote(provider === 'local' ? 'Saved. Facts stay on this device.' : 'Saved. The key is in the secure store.');
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'Could not save the key in the secure store.');
    }
  };

  const removeKey = async () => {
    setNote('');
    try {
      await saveMemoryProviderKey(provider, '');
      setKeyInput('');
      setNote('The saved key was removed.');
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'Could not remove the key from the secure store.');
    }
  };

  const inputStyle = [styles.input, { color: colors.text, borderColor: colors.border }];
  const keyLabel = provider === 'custom' ? 'Bearer token (optional)' : 'API key';
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']} testID="memory-provider-screen">
      <ScreenHeader title="Memory provider" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.note}>
          Choose where the assistant saves facts you ask it to remember and finds them again for a later question.
          The on-device choice keeps facts in Atlantis memory. A hosted or custom provider sends the question or fact to that service. Keys stay in the device&apos;s secure store and are never shown again after saving.
        </Text>
        {MEMORY_PROVIDERS.map((item) => {
          const selected = item.id === provider;
          return (
            <TouchableOpacity
              key={item.id}
              onPress={() => choose(item.id)}
              style={[styles.card, { borderColor: selected ? colors.primary : colors.border }]}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              testID={`memory-provider-${item.id}`}
            >
              <Text style={styles.title}>{item.name}{selected ? ' (in use)' : ''}</Text>
              <Text style={styles.note}>{item.note}</Text>
            </TouchableOpacity>
          );
        })}

        <View style={[styles.card, { borderColor: colors.border }]}>
          <Text style={styles.title}>{info.name} settings</Text>
          {provider !== 'local' ? (
            <TextInput value={userId} onChangeText={setUserIdDraft} placeholder="Person or account id (for example atlas-user)"
              placeholderTextColor={colors.textMuted} autoCapitalize="none" autoCorrect={false} style={inputStyle} testID="memory-user-id" />
          ) : null}
          {provider === 'custom' ? (
            <TextInput value={customUrl} onChangeText={setCustomUrlDraft} placeholder="http://127.0.0.1:8080/memory"
              placeholderTextColor={colors.textMuted} autoCapitalize="none" autoCorrect={false} style={inputStyle} testID="memory-custom-url" />
          ) : null}
          {provider !== 'local' ? (
            <>
              <TextInput value={keyInput} onChangeText={setKeyInput} placeholder={savedKey ? `${keyLabel} (saved; type a new one to replace it)` : keyLabel}
                placeholderTextColor={colors.textMuted} autoCapitalize="none" autoCorrect={false} secureTextEntry style={inputStyle} testID="memory-key" />
              <Text style={styles.note} testID="memory-key-state">{savedKey ? 'A key is saved in the secure store.' : 'No key is saved for this provider.'}</Text>
            </>
          ) : null}
          <View style={styles.buttons}>
            <Button title="Save" onPress={() => { void save(); }} testID="memory-save" />
            {provider !== 'local' && savedKey ? (
              <Button title="Remove saved key" variant="outline" onPress={() => { void removeKey(); }} testID="memory-remove-key" />
            ) : null}
          </View>
          {note ? <Text style={styles.note} testID="memory-note">{note}</Text> : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: SPACING.lg, paddingBottom: SPACING.xxl * 2, gap: SPACING.sm },
  card: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, gap: SPACING.sm },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  title: { ...TYPOGRAPHY.body },
  note: { ...TYPOGRAPHY.bodySmall },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: 8, padding: SPACING.md, minHeight: 44 },
});

/**
 * Settings screen for where Atlantis keeps remembered facts (Hermes Agent style memory providers): on this device,
 * Mem0, Supermemory, or a custom HTTP memory server. API keys are kept in the device keychain, never in plain storage.
 * A hosted provider cannot become active until its API key is saved; a link shows where to get the key.
 */
import React, { useEffect, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { ScreenHeader } from '../components/ScreenHeader';
import { Button } from '../components/Button';
import {
  MEMORY_PROVIDERS, saveMemoryProviderKey, useMemoryProviderSettings, type MemoryProviderId,
} from '../memory/memoryProviders';

/** Settings screen for the external memory provider. */
export const MemoryProviderScreen: React.FC = () => {
  const { colors } = useTheme();
  const activeProvider = useMemoryProviderSettings((s) => s.provider);
  const savedUserId = useMemoryProviderSettings((s) => s.userId);
  const savedCustomUrl = useMemoryProviderSettings((s) => s.customUrl);
  const keys = useMemoryProviderSettings((s) => s.keys);
  const [editingProvider, setEditingProvider] = useState<MemoryProviderId>(activeProvider);
  const [userId, setUserIdDraft] = useState(savedUserId);
  const [customUrl, setCustomUrlDraft] = useState(savedCustomUrl);
  const [keyInput, setKeyInput] = useState('');
  const [note, setNote] = useState('');
  const info = MEMORY_PROVIDERS.find((p) => p.id === editingProvider) ?? MEMORY_PROVIDERS[0];
  const savedKey = (keys[editingProvider] ?? '').length > 0;
  const active = editingProvider === activeProvider;

  useEffect(() => {
    void useMemoryProviderSettings.getState().loadSecureKeys();
  }, []);

  const choose = (id: MemoryProviderId) => {
    setEditingProvider(id);
    setKeyInput('');
    setNote('');
  };

  const save = async () => {
    setNote('');
    const url = customUrl.trim();
    const typedKey = keyInput.trim();
    const hasKey = savedKey || typedKey.length > 0;
    if (info.needs === 'key' && !hasKey) {
      setNote(`Add a ${info.name} API key before turning this provider on. Use the link below to get one.`);
      return;
    }
    if (info.id === 'custom' && !/^https?:\/\//i.test(url)) {
      setNote('Set the custom memory URL, starting with http:// or https://.');
      return;
    }
    try {
      if (info.id !== 'local' && typedKey) await saveMemoryProviderKey(info.id, typedKey);
      useMemoryProviderSettings.getState().setUserId(userId);
      useMemoryProviderSettings.getState().setCustomUrl(url);
      useMemoryProviderSettings.getState().setProvider(info.id);
      setKeyInput('');
      setNote(info.id === 'local'
        ? 'Saved. Facts stay on this device.'
        : info.needs === 'key' || hasKey
          ? 'Saved. The key is in the secure store.'
          : 'Saved.');
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'Could not save the key in the secure store.');
    }
  };

  const removeKey = async () => {
    setNote('');
    try {
      await saveMemoryProviderKey(editingProvider, '');
      setKeyInput('');
      const wasActive = activeProvider === editingProvider;
      if (wasActive && editingProvider !== 'custom') {
        useMemoryProviderSettings.getState().setProvider('local');
        setNote('The saved key was removed. Memory provider switched to On this device.');
      } else {
        setNote('The saved key was removed.');
      }
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'Could not remove the key from the secure store.');
    }
  };

  const inputStyle = [styles.input, { color: colors.text, borderColor: colors.border }];
  const keyLabel = info.id === 'custom' ? 'Bearer token (optional)' : 'API key';
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']} testID="memory-provider-screen">
      <ScreenHeader title="Memory provider" />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <Text style={[styles.note, { color: colors.textSecondary }]}>
          Choose where the assistant saves facts you ask it to remember and finds them again for a later question.
          On this device keeps facts in Atlantis memory. A hosted or custom provider sends the question or fact to that service.
          Keys stay in the device&apos;s secure store and are never shown again after saving.
        </Text>
        {MEMORY_PROVIDERS.map((item) => {
          const selected = item.id === editingProvider;
          const inUse = item.id === activeProvider;
          return (
            <TouchableOpacity
              key={item.id}
              onPress={() => choose(item.id)}
              style={[styles.card, { borderColor: inUse ? colors.primary : colors.border, backgroundColor: colors.surface }]}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              testID={`memory-provider-${item.id}`}
            >
              <Text style={[styles.title, { color: colors.text }]}>{item.name}{inUse ? ' (in use)' : selected ? ' (setting up)' : ''}</Text>
              <Text style={[styles.note, { color: colors.textSecondary }]}>{item.note}</Text>
            </TouchableOpacity>
          );
        })}

        <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          <Text style={[styles.title, { color: colors.text }]}>{info.name} settings</Text>
          {info.id !== 'local' ? (
            <TextInput value={userId} onChangeText={setUserIdDraft} placeholder="Person or account id (for example atlas-user)"
              placeholderTextColor={colors.textMuted} autoCapitalize="none" autoCorrect={false} style={inputStyle} testID="memory-user-id" />
          ) : null}
          {info.id === 'custom' ? (
            <TextInput value={customUrl} onChangeText={setCustomUrlDraft} placeholder="http://127.0.0.1:8080/memory"
              placeholderTextColor={colors.textMuted} autoCapitalize="none" autoCorrect={false} style={inputStyle} testID="memory-custom-url" />
          ) : null}
          {info.id !== 'local' ? (
            <>
              <TextInput value={keyInput} onChangeText={setKeyInput} placeholder={savedKey ? `${keyLabel} (saved; type a new one to replace it)` : keyLabel}
                placeholderTextColor={colors.textMuted} autoCapitalize="none" autoCorrect={false} secureTextEntry style={inputStyle} testID="memory-key" />
              <Text style={[styles.note, { color: colors.textSecondary }]} testID="memory-key-state">{savedKey ? 'A key is saved in the secure store.' : 'No key is saved for this provider.'}</Text>
              {info.keyUrl ? (
                <TouchableOpacity
                  style={styles.link}
                  onPress={() => { Linking.openURL(info.keyUrl!).catch(() => setNote('Could not open the key page. Copy the address and open it in your browser.')); }}
                  accessibilityRole="link"
                  testID={`memory-key-link-${info.id}`}
                >
                  <Icon name="external-link" size={16} color={colors.primary} />
                  <Text style={[styles.linkText, { color: colors.primary }]}>{info.keyLabel ?? `Get a ${info.name} API key`}</Text>
                </TouchableOpacity>
              ) : null}
              {info.needs === 'key' && !savedKey && !keyInput.trim() ? (
                <Text style={[styles.note, { color: colors.textMuted }]} testID="memory-key-required">{info.name} stays off until you add its API key.</Text>
              ) : null}
            </>
          ) : null}
          <View style={styles.buttons}>
            <Button title={info.id === 'local' ? 'Save' : active && savedKey ? 'Save changes' : 'Save and use'} onPress={() => { void save(); }} testID="memory-save" />
            {info.id !== 'local' && savedKey ? (
              <Button title="Remove saved key" variant="outline" onPress={() => { void removeKey(); }} testID="memory-remove-key" />
            ) : null}
          </View>
          {note ? <Text style={[styles.note, { color: colors.textSecondary }]} testID="memory-note">{note}</Text> : null}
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
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: 8, padding: SPACING.md, minHeight: SIZES.touchTarget },
  link: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, minHeight: SIZES.touchTarget },
  linkText: { ...TYPOGRAPHY.bodySmall },
});

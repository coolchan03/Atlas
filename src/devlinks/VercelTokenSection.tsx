import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { loadVercelToken, saveVercelToken } from './vercel';

/** Coding rules: the Vercel token for the read-only deploy status tool. Kept in the system keychain. */
export const VercelTokenSection: React.FC = () => {
  const { colors } = useTheme();
  const [saved, setSaved] = useState(false);
  const [input, setInput] = useState('');
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => { loadVercelToken().then((t) => setSaved(!!t)).catch(() => setSaved(false)); }, []);
  const save = (value: string) => {
    saveVercelToken(value).then(() => { setSaved(!!value.trim()); setInput(''); setNote(value.trim() ? 'Token saved on this device.' : 'Token removed.'); })
      .catch((e) => setNote(String(e?.message || e)));
  };
  return (
    <View style={styles.wrap} testID="vercel-token">
      <Text style={[styles.title, { color: colors.text }]}>Vercel</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>
        {saved ? 'A token is saved. Chats can read your latest deployments.' : 'Add a Vercel token so chats can read deploy status. Atlantis only reads; it never deploys.'}
      </Text>
      <TextInput value={input} onChangeText={setInput} placeholder="Vercel token" placeholderTextColor={colors.textMuted} secureTextEntry autoCapitalize="none" autoCorrect={false}
        style={[styles.input, { color: colors.text, borderColor: colors.border }]} accessibilityLabel="Vercel token" testID="vercel-token-input" />
      <Button title="Save token" onPress={() => save(input)} disabled={!input.trim()} testID="vercel-token-save" />
      {saved && <Button title="Remove token" variant="outline" onPress={() => save('')} testID="vercel-token-remove" />}
      {!!note && <Text style={[styles.meta, { color: colors.textSecondary }]}>{note}</Text>}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3 },
  meta: { ...TYPOGRAPHY.bodySmall },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: 8, padding: SPACING.md },
});

import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { whatToTry } from '../../utils/whatToTry';
import { importExchange, MIN_PASSPHRASE, openExchangeFile, saveExchangeFile, type OpenedExchange } from '../../services/nearbySync/exchangeFile';
import { describePreview } from '../../services/nearbySync/mergePreview';

/** Merge two devices with no network at all: save a file on one, open it on the other, and the other way round. */
export function ExchangeFileSection() {
  const { colors } = useTheme();
  const [passphrase, setPassphrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [opened, setOpened] = useState<OpenedExchange | null>(null);
  const ready = passphrase.length >= MIN_PASSPHRASE && !busy;

  const run = async (title: string, work: () => Promise<void>) => {
    setBusy(true); setNote('');
    try { await work(); } catch (e) { Alert.alert(title, whatToTry(e)); }
    finally { setBusy(false); }
  };
  const save = () => run('Could not save the file', async () => {
    const saved = await saveExchangeFile(passphrase);
    if (saved) setNote([`Saved ${saved.name}. Open it on the other device with the same passphrase.`, saved.note].filter(Boolean).join(' '));
  });
  const open = () => run('Could not open the file', async () => {
    setOpened(await openExchangeFile(passphrase));
  });
  const merge = () => run('Could not merge', async () => {
    if (!opened) return;
    await importExchange(opened);
    setNote(`Merged the file from ${opened.from}. Conflict copies, if any, are in Sync conflicts.`);
    setOpened(null); setPassphrase('');
  });

  const button = (label: string, onPress: () => void, { testID, enabled }: { testID: string; enabled: boolean }) => (
    <Pressable testID={testID} accessibilityRole="button" accessibilityState={{ disabled: !enabled }} disabled={!enabled}
      onPress={onPress} style={[styles.button, { borderColor: colors.primary }, !enabled && styles.disabled]} accessibilityLabel={label}>
      <Text style={[styles.buttonText, { color: colors.primary }]}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={[styles.card, { borderColor: colors.border }]}>
      <Text style={[styles.title, { color: colors.text }]}>Exchange by file (no network)</Text>
      <Text style={[styles.note, { color: colors.textSecondary }]}>
        Save a file on each device and open it on the other. Chats, projects, agents and settings are merged; nothing is
        overwritten without keeping a copy. API keys, models, recording audio, voice samples and large documents are not included.
      </Text>
      <Text style={[styles.label, { color: colors.text }]}>Passphrase</Text>
      <TextInput testID="exchange-passphrase" value={passphrase} onChangeText={(v) => { setPassphrase(v); setOpened(null); }}
        secureTextEntry autoCapitalize="none" autoCorrect={false} editable={!busy} accessibilityLabel="Exchange file passphrase"
        placeholder={`Passphrase, at least ${MIN_PASSPHRASE} characters`} placeholderTextColor={colors.textMuted}
        style={[styles.input, { borderColor: colors.border, color: colors.text }]} />
      <View style={styles.row}>
        {button('Save file', save, { testID: 'exchange-save', enabled: ready })}
        {button('Open file', open, { testID: 'exchange-open', enabled: ready })}
      </View>
      {opened && (
        <View testID="exchange-preview" style={[styles.preview, { borderTopColor: colors.border }]}>
          <Text style={[styles.note, { color: colors.text }]}>{`From ${opened.from}, saved ${new Date(opened.createdAt).toLocaleString()}`}</Text>
          <Text style={[styles.note, { color: colors.textSecondary }]}>{describePreview(opened.preview)}</Text>
          <View style={styles.row}>
            {button('Merge', merge, { testID: 'exchange-merge', enabled: !busy })}
            {button('Cancel', () => setOpened(null), { testID: 'exchange-cancel', enabled: !busy })}
          </View>
        </View>
      )}
      {!!note && <Text testID="exchange-note" style={[styles.note, { color: colors.textSecondary }]}>{note}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, gap: SPACING.sm, marginBottom: SPACING.md },
  title: { ...TYPOGRAPHY.h3 },
  label: { ...TYPOGRAPHY.label },
  note: { ...TYPOGRAPHY.bodySmall },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: 6, padding: SPACING.sm },
  row: { flexDirection: 'row', gap: SPACING.sm, flexWrap: 'wrap' },
  button: { borderWidth: 1, borderRadius: 6, paddingVertical: SPACING.sm, paddingHorizontal: SPACING.md, minHeight: 44, justifyContent: 'center' as const },
  buttonText: { ...TYPOGRAPHY.body },
  disabled: { opacity: 0.4 },
  preview: { borderTopWidth: 1, paddingTop: SPACING.sm, gap: SPACING.sm },
});

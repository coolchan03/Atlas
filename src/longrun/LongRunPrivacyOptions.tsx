import React from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { TYPOGRAPHY } from '../constants';
import { longRunEncryptionAvailable } from './encryptedStorage';

export function LongRunPrivacyOptions({ privateRun, setPrivate, powerPause, setPowerPause, lockPrivacy = false }: { privateRun: boolean; setPrivate: (v: boolean) => void; powerPause: boolean; setPowerPause: (v: boolean) => void; lockPrivacy?: boolean }) {
  const { colors } = useTheme();
  const available = longRunEncryptionAvailable();
  return <View style={styles.options}>
    <View style={styles.row}>
      <Switch value={privateRun} disabled={!available || lockPrivacy} onValueChange={setPrivate} testID="longrun-private" accessibilityLabel="Private device-only run" />
      <Text style={[styles.label, { color: colors.text, ...TYPOGRAPHY.bodySmall }]}>Private device-only run</Text>
    </View>
    <Text style={{ color: colors.textSecondary, ...TYPOGRAPHY.bodySmall }}>{lockPrivacy ? 'Privacy mode is fixed for a saved run. Create another run to change it.' : available ? 'Private runs use the local model and storage encrypted with a key kept on this device. No normal chat or automatic report export. They are not PIN-locked. Original files are unchanged.' : 'Private encrypted runs need device encryption, which this device does not offer. Ordinary runs may be stored unencrypted.'}</Text>
    <View style={styles.row}>
      <Switch value={powerPause} onValueChange={setPowerPause} testID="longrun-power-pause" accessibilityLabel="Pause on low battery or heat" />
      <Text style={[styles.label, { color: colors.text, ...TYPOGRAPHY.bodySmall }]}>Pause between AI calls at battery limit or high heat; resume manually</Text>
    </View>
  </View>;
}

const styles = StyleSheet.create({ options: { gap: 8 }, row: { flexDirection: 'row', alignItems: 'center', gap: 8 }, label: { flex: 1 } });

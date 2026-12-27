import React, { useEffect, useMemo, useState } from 'react';
import { extractPairingLink, pairingCodeFor } from '../../services/nearbySync/pairingLink';
import { Alert, Pressable, Share, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import qrcode from 'qrcode-generator';
import { nearbyAvailable, nearbySync, qrScanAvailable, scanPairingCode } from '../../services/nearbySync';
import type { NearbyStatus } from '../../services/nearbySync';
import { useTheme } from '../../theme';
import { whatToTry } from '../../utils/whatToTry';
import { EmptyState } from '../EmptyState';
import { HUE, ON_COLOR } from '../../design/hues';
import { FONT_SIZE } from '../../constants';

/** Scannable pairing invitation. Its short-lived key must never be logged. */
function AtlasPairingQr({ value }: { value: string }) {
  const matrix = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(value);
    qr.make();
    const size = qr.getModuleCount();
    const cells: string[] = [];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      if (qr.isDark(y, x)) cells.push(`M${  x + 4  } ${  y + 4  }h1v1h-1z`);
    }
    return { path: cells.join(''), size: size + 8 };
  }, [value]);
  return (
    <Svg width={224} height={224} viewBox={`0 0 ${  matrix.size  } ${  matrix.size}`}>
      <Rect width={matrix.size} height={matrix.size} fill={HUE.white} />
      <Path d={matrix.path} fill={HUE.gray900} />
    </Svg>
  );
}
export function NearbySyncSettings() {
  const { colors } = useTheme();
  const [status, setStatus] = useState<NearbyStatus>(nearbySync.getStatus());
  const [invitation, setInvitation] = useState('');
  const [paste, setPaste] = useState('');
  const [working, setWorking] = useState(false);
  useEffect(() => nearbySync.subscribe(setStatus), []);
  const onEnable = async (next: boolean) => {
    setWorking(true);
    try {
      await nearbySync.setEnabled(next);
      if (!next) setInvitation('');
    } catch (e) { Alert.alert('Sync unavailable', whatToTry(e)); }
    finally { setWorking(false); }
  };
  const onInvite = async () => {
    setWorking(true);
    try { setInvitation(await nearbySync.createInvitation()); }
    catch (e) { Alert.alert('Pairing error', whatToTry(e)); }
    finally { setWorking(false); }
  };
  const onPair = async (value: string) => {
    const link = extractPairingLink(value);
    if (!link) {
      Alert.alert('Invalid invitation', 'Scan or paste an Atlantis QR pairing invitation.');
      return;
    }
    const shown = pairingCodeFor(link);
    const go = await new Promise<boolean>((resolve) => Alert.alert('Check the code',
      `This code must match the one on the other phone: ${shown}`, [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Codes match', onPress: () => resolve(true) },
      ]));
    if (!go) return;
    setWorking(true);
    try {
      await nearbySync.joinInvitation(link);
      setPaste('');
      Alert.alert('Paired', 'Atlantis will sync when both devices are open on the same local network.');
    } catch (e) { Alert.alert('Pairing failed', whatToTry(e)); }
    finally { setWorking(false); }
  };
  const onScan = async () => {
    try {
      const link = await scanPairingCode();
      if (link) await onPair(link);
    } catch (e) { Alert.alert('Could not scan', String(e instanceof Error ? e.message : e)); }
  };
  const manualSync = async (peer: string) => {
    setWorking(true);
    try { await nearbySync.syncPeer(peer); Alert.alert('Synced', 'Changes were exchanged securely.'); }
    catch (e) { Alert.alert('Could not sync', whatToTry(e)); }
    finally { setWorking(false); }
  };
  const forget = (peer: string) => Alert.alert('Unpair device?', 'This revokes access to future sync. Existing files remain on both devices.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Unpair', style: 'destructive', onPress: () =>
      nearbySync.unpair(peer).catch(e => Alert.alert('Could not unpair', whatToTry(e))) },
  ]);
  if (!nearbyAvailable) return null;
  return (
    <View style={[styles.container, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.header}>
        <View style={styles.titleGroup}>
          <Text style={[styles.title, { color: colors.text }]}>Offline device sync</Text>
          <Text style={[styles.description, { color: colors.textSecondary }]}>
            Encrypted, optional, no Internet, no password. Syncs chats, agents, projects, files, settings, learning, maps, notes and recordings. Credential sharing is separate and off by default.
          </Text>
        </View>
        <Switch testID="nearby-sync-toggle" disabled={working} value={status.enabled} onValueChange={onEnable} />
      </View>
      {status.enabled && <>
        <Text style={[styles.note, { color: colors.textSecondary }]}>
          Both devices must have Atlas open and share Wi-Fi or a hotspot. Locked chats and projects transfer only when available as PIN-sealed data. Temporary private chats and lock PINs never transfer. Credential sharing is optional; downloaded models and voices stay device-specific.
        </Text>
        <View style={styles.header}>
          <View style={styles.titleGroup}>
            <Text style={[styles.subtitle, { color: colors.text }]}>Share API credentials</Text>
            <Text style={[styles.description, { color: colors.textSecondary }]}>Off by default. Enable on both trusted devices to synchronize API keys securely.</Text>
          </View>
          <Switch testID="nearby-secrets-toggle" disabled={working} value={status.shareSecrets}
            onValueChange={(enabled) => { void nearbySync.setShareSecrets(enabled).catch(e => Alert.alert('Could not change credential sharing', whatToTry(e))); }} />
        </View>
        {status.pairingCheck && <View testID="nearby-pairing-check" style={[styles.qrWrapper, { borderColor: colors.primary }]}>
          <Text style={[styles.subtitle, { color: colors.text }]}>Another device wants to pair</Text>
          <Text testID="nearby-pairing-check-code" style={[styles.subtitle, { color: colors.primary }]}>{`Code: ${status.pairingCheck.code}`}</Text>
          <Text style={[styles.note, { color: colors.textSecondary }]}>Confirm only if the other phone shows this same code.</Text>
          <Pressable testID="nearby-pairing-confirm" style={[styles.button, { backgroundColor: colors.primary }]} onPress={() => nearbySync.answerPairing(true)}>
            <Text style={[styles.buttonText, { color: colors.onPrimary ?? ON_COLOR }]}>Codes match</Text>
          </Pressable>
          <Pressable testID="nearby-pairing-cancel" onPress={() => nearbySync.answerPairing(false)}><Text style={{ color: colors.primary }}>Cancel</Text></Pressable>
        </View>}
        <Pressable testID="nearby-pair-button" style={[styles.button, { backgroundColor: colors.primary }]} disabled={working} onPress={onInvite}>
          <Text style={[styles.buttonText, { color: colors.onPrimary ?? ON_COLOR }]}>Show pairing QR code</Text>
        </Pressable>
        {invitation ? <View style={styles.qrWrapper}>
          <Text testID="nearby-pairing-code" accessibilityLabel={`Pairing code ${pairingCodeFor(invitation)}`}>{`Code: ${pairingCodeFor(invitation)}`}</Text>
          <AtlasPairingQr value={invitation} />
          <Text style={[styles.note, { color: colors.textSecondary }]}>On the other device, tap Scan the other device's code, or paste the link. Valid for 10 minutes.</Text>
          <Pressable testID="nearby-share-link" onPress={() => { void Share.share({ message: invitation, title: 'Atlantis pairing link' }).catch(e => Alert.alert('Could not share link', whatToTry(e))); }}>
            <Text style={{ color: colors.primary }}>Share link to the other device</Text>
          </Pressable>
          <Pressable onPress={() => setInvitation('')}><Text style={{ color: colors.primary }}>Hide QR code</Text></Pressable>
        </View> : null}
        {qrScanAvailable && (
          <Pressable testID="nearby-scan-button" style={[styles.button, { backgroundColor: colors.primary }]} disabled={working} onPress={onScan}>
            <Text style={[styles.buttonText, { color: colors.onPrimary ?? ON_COLOR }]}>Scan the other device's code</Text>
          </Pressable>
        )}
        <TextInput testID="nearby-pair-link" value={paste} onChangeText={setPaste}
          secureTextEntry autoCapitalize="none" autoCorrect={false}
          placeholder="Or paste an Atlantis pairing link" placeholderTextColor={colors.textMuted}
          style={[styles.input, { borderColor: colors.border, color: colors.text }]} />
        <Pressable testID="nearby-join-button" disabled={working || paste.length === 0}
          onPress={() => onPair(paste)} style={[styles.button, { backgroundColor: colors.primary }]}>
          <Text style={[styles.buttonText, { color: colors.onPrimary ?? ON_COLOR }]}>Pair from link</Text>
        </Pressable>
        <Text style={[styles.subtitle, { color: colors.text }]}>Trusted devices</Text>
        {status.peers.length === 0 && <EmptyState icon="smartphone" title="No devices paired yet" body="Tap Pair a phone below, then enter the code on the other phone to sync chats and settings." />}
        {status.peers.map(peer => <View key={peer.id} style={styles.peerRow}>
          <View style={styles.peerInfo}>
            <Text style={{ color: colors.text }}>Device {peer.id.slice(0, 8)}</Text>
            <Text style={[styles.note, { color: colors.textMuted }]}>{peer.address}</Text>
          </View>
          <Pressable testID={`sync-${  peer.id}`} disabled={working} onPress={() => manualSync(peer.id)}>
            <Text style={{ color: colors.primary }}>Sync</Text>
          </Pressable>
          <Pressable testID={`unpair-${  peer.id}`} onPress={() => forget(peer.id)}>
            <Text style={{ color: colors.textMuted }}>Unpair</Text>
          </Pressable>
        </View>)}
        {status.lastSync && <Text style={[styles.note, { color: colors.textSecondary }]}>Last sync: {new Date(status.lastSync).toLocaleString()}</Text>}
        {status.lastRemoved && <Text testID="sync-removed" style={[styles.note, { color: colors.textSecondary }]}>{status.lastRemoved}</Text>}
        {status.transfer && (
          <View testID="sync-transfer">
            <Text style={[styles.note, { color: colors.textSecondary }]}>{status.transfer.receiving ? 'Receiving' : 'Sending'} {status.transfer.label}{status.transfer.receiving ? '' : ` (${status.transfer.doc} of ${status.transfer.docs})`}: {status.transfer.percent}%</Text>
            {!status.transfer.receiving && <Pressable onPress={() => nearbySync.stopTransfer()} accessibilityRole="button" testID="sync-transfer-cancel"><Text style={{ color: colors.primary }}>Cancel sending</Text></Pressable>}
          </View>
        )}
        {status.syncing && <Text style={[styles.note, { color: colors.textSecondary }]}>Synchronizing…</Text>}
        {status.lastError && <Text style={[styles.note, { color: colors.textSecondary }]}>Last issue: {status.lastError}</Text>}
      </>}
    </View>
  );
}
const styles = StyleSheet.create({
  container: { borderWidth: 1, borderRadius: 12, padding: 16, gap: 12, marginBottom: 20 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  titleGroup: { flex: 1 },
  title: { fontWeight: '400', fontSize: FONT_SIZE.section },
  subtitle: { fontWeight: '400', fontSize: FONT_SIZE.bodyLarge },
  description: { fontSize: FONT_SIZE.small, marginTop: 3 },
  note: { fontSize: FONT_SIZE.small },
  button: { padding: 12, borderRadius: 8, alignItems: 'center' },
  // eslint-disable-next-line react-native/no-color-literals
  buttonText: { color: ON_COLOR, fontWeight: '400' },
  input: { borderWidth: 1, borderRadius: 8, padding: 10 },
  qrWrapper: { alignItems: 'center', gap: 8, padding: 10 },
  peerRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 5 },
  peerInfo: { flex: 1 },
});

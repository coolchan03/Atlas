import React, { useEffect, useMemo, useState } from 'react';
import { extractPairingLink, pairingCodeFor } from '../../services/nearbySync/pairingLink';
import { Alert, Modal, Pressable, Share, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import qrcode from 'qrcode-generator';
import { nearbyAvailable, nearbySync, peerLabel, peerSyncLabel, qrScanAvailable, scanPairingCode } from '../../services/nearbySync';
import type { NearbyStatus, Peer } from '../../services/nearbySync';
import { useTheme } from '../../theme';
import { whatToTry } from '../../utils/whatToTry';
import { EmptyState } from '../EmptyState';
import { HUE, ON_COLOR, scrim } from '../../design/hues';
import { FONT_SIZE, SPACING } from '../../constants';
import { SIZES } from '../../design/tokens';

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
    <View accessible accessibilityRole="image" accessibilityLabel="Pairing QR code" testID="nearby-pairing-qr">
      <Svg width={224} height={224} viewBox={`0 0 ${  matrix.size  } ${  matrix.size}`}>
        <Rect width={matrix.size} height={matrix.size} fill={HUE.white} />
        <Path d={matrix.path} fill={HUE.gray900} />
      </Svg>
    </View>
  );
}
const MODAL_SCRIM = scrim(0.45);
const canJoinPairing = (working: boolean, paste: string): boolean => !working && paste.length > 0;

type Colors = ReturnType<typeof useTheme>['colors'];

function DeviceNameBox({ colors, value, saved, disabled, onChange, onSave }: {
  colors: Colors; value: string; saved: string; disabled: boolean; onChange: (value: string) => void; onSave: () => void;
}) {
  const canSave = !disabled && !!value.trim() && value.trim() !== saved;
  return (
    <View style={styles.nameBox}>
      <Text style={[styles.subtitle, { color: colors.text }]}>This device's name</Text>
      <Text style={[styles.note, { color: colors.textSecondary }]}>The other paired device sees this name. Names are shown only to your paired devices.</Text>
      <View style={styles.nameRow}>
        <TextInput testID="nearby-device-name-input" value={value} onChangeText={onChange} maxLength={60}
          placeholder="For example, Sam's phone" placeholderTextColor={colors.textMuted} editable={!disabled}
          accessibilityLabel="This device's name" style={[styles.nameInput, { borderColor: colors.border, color: colors.text }]} />
        <Pressable testID="nearby-device-name-save" disabled={!canSave} onPress={onSave} accessibilityRole="button" accessibilityLabel="Save device name" accessibilityState={{ disabled: !canSave }}
          style={[styles.smallButton, { backgroundColor: colors.primary }, !canSave && styles.disabledButton]}>
          <Text style={[styles.buttonText, { color: colors.onPrimary ?? ON_COLOR }]}>Save name</Text>
        </Pressable>
      </View>
    </View>
  );
}

function RenameDialog({ peer, draft, disabled, onChange, onClose, onSave }: {
  peer: Peer | null; draft: string; disabled: boolean; onChange: (value: string) => void; onClose: () => void; onSave: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Modal transparent visible={!!peer} animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalScrim}>
        <View accessibilityViewIsModal style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text accessibilityRole="header" style={[styles.subtitle, { color: colors.text }]}>Rename device</Text>
          <Text style={[styles.note, { color: colors.textSecondary }]}>Choose a name for {peer ? peerLabel(peer) : 'this device'}. Leave it empty to use the name the device sends.</Text>
          <Text style={[styles.note, { color: colors.text }]}>Device name</Text>
          <TextInput testID="nearby-rename-input" autoFocus value={draft} onChangeText={onChange} maxLength={60}
            placeholder={peer?.name || 'Device name'} placeholderTextColor={colors.textMuted} accessibilityLabel="Device name"
            style={[styles.input, { borderColor: colors.border, color: colors.text }]} />
          <View style={styles.modalActions}>
            <Pressable testID="nearby-rename-cancel" onPress={onClose} accessibilityRole="button" accessibilityLabel="Cancel rename" style={styles.linkButton}><Text style={{ color: colors.textSecondary }}>Cancel</Text></Pressable>
            <Pressable testID="nearby-rename-save" disabled={disabled} onPress={onSave} accessibilityRole="button" accessibilityLabel="Save device name" accessibilityState={{ disabled }} style={styles.linkButton}><Text style={{ color: colors.primary }}>Save</Text></Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function PairingCheckPanel({ check, onAnswer }: { check: NonNullable<NearbyStatus['pairingCheck']>; onAnswer: (matches: boolean) => void }) {
  const { colors } = useTheme();
  return (
    <View testID="nearby-pairing-check" style={[styles.qrWrapper, { borderColor: colors.primary }]}>
      <Text accessibilityRole="header" style={[styles.subtitle, { color: colors.text }]}>{check.peerName ? `${check.peerName} wants to pair` : 'Another device wants to pair'}</Text>
      <Text testID="nearby-pairing-check-code" style={[styles.subtitle, { color: colors.primary }]}>{`Code: ${check.code}`}</Text>
      <Text style={[styles.note, { color: colors.textSecondary }]}>Confirm only if the other phone shows this same code.</Text>
      <Pressable testID="nearby-pairing-confirm" accessibilityRole="button" accessibilityLabel="Codes match, pair devices" style={[styles.button, { backgroundColor: colors.primary }]} onPress={() => onAnswer(true)}>
        <Text style={[styles.buttonText, { color: colors.onPrimary ?? ON_COLOR }]}>Codes match</Text>
      </Pressable>
      <Pressable testID="nearby-pairing-cancel" onPress={() => onAnswer(false)} accessibilityRole="button" accessibilityLabel="Cancel pairing" style={styles.linkButton}><Text style={{ color: colors.primary }}>Cancel</Text></Pressable>
    </View>
  );
}

function ScanButton({ disabled, onPress }: { disabled: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable testID="nearby-scan-button" accessibilityRole="button" accessibilityLabel="Scan the other device's QR code" accessibilityState={{ disabled }} style={[styles.button, { backgroundColor: colors.primary }]} disabled={disabled} onPress={onPress}>
      <Text style={[styles.buttonText, { color: colors.onPrimary ?? ON_COLOR }]}>Scan the other device's code</Text>
    </Pressable>
  );
}

function InvitationCard({ invitation, onHide }: { invitation: string; onHide: () => void }) {
  const { colors } = useTheme();
  return (
    <View style={styles.qrWrapper}>
      <Text testID="nearby-pairing-code" accessibilityLabel={`Pairing code ${pairingCodeFor(invitation)}`}>{`Code: ${pairingCodeFor(invitation)}`}</Text>
      <AtlasPairingQr value={invitation} />
      <Text style={[styles.note, { color: colors.textSecondary }]}>On the other device, tap Scan the other device's code, or paste the link. Valid for 10 minutes.</Text>
      <Pressable testID="nearby-share-link" accessibilityRole="button" accessibilityLabel="Share pairing link to the other device" style={styles.linkButton} onPress={() => { void Share.share({ message: invitation, title: 'Atlantis pairing link' }).catch(e => Alert.alert('Could not share link', whatToTry(e))); }}>
        <Text style={{ color: colors.primary }}>Share link to the other device</Text>
      </Pressable>
      <Pressable testID="nearby-hide-invite" accessibilityRole="button" accessibilityLabel="Hide pairing QR code" style={styles.linkButton} onPress={onHide}><Text style={{ color: colors.primary }}>Hide QR code</Text></Pressable>
    </View>
  );
}

function PeerRow({ peer, lastSync, colors, working, onRename, onSync, onForget }: {
  peer: Peer; lastSync?: string; colors: Colors; working: boolean; onRename: (peer: Peer) => void; onSync: (id: string) => void; onForget: (id: string) => void;
}) {
  const label = peerLabel(peer);
  return (
    <View style={styles.peerRow}>
      <View style={styles.peerInfo}>
        <Text style={{ color: colors.text }} testID={`peer-name-${peer.id}`}>{label}</Text>
        <Text style={[styles.note, { color: colors.textMuted }]}>{peer.address}</Text>
        <Text testID={`peer-last-sync-${peer.id}`} style={[styles.note, { color: colors.textMuted }]}>{peerSyncLabel(lastSync)}</Text>
      </View>
      <Pressable testID={`rename-${peer.id}`} disabled={working} onPress={() => onRename(peer)} accessibilityRole="button" accessibilityLabel={`Rename ${label}`} accessibilityState={{ disabled: working }} style={styles.linkButton}>
        <Text style={{ color: colors.primary }}>Rename</Text>
      </Pressable>
      <Pressable testID={`sync-${peer.id}`} disabled={working} onPress={() => onSync(peer.id)} accessibilityRole="button" accessibilityLabel={`Sync with ${label}`} accessibilityState={{ disabled: working }} style={styles.linkButton}>
        <Text style={{ color: colors.primary }}>Sync</Text>
      </Pressable>
      <Pressable testID={`unpair-${peer.id}`} disabled={working} onPress={() => onForget(peer.id)} accessibilityRole="button" accessibilityLabel={`Unpair ${label}`} accessibilityState={{ disabled: working }} style={styles.linkButton}>
        <Text style={{ color: colors.textMuted }}>Unpair</Text>
      </Pressable>
    </View>
  );
}

function SyncIssueRow({ error, working, syncing, onRetry, colors }: { error?: string; working: boolean; syncing: boolean; onRetry: () => void; colors: Colors }) {
  if (!error) return null;
  const disabled = working || syncing;
  return (
    <View style={styles.errorRow} testID="nearby-last-error-row">
      <Text testID="nearby-last-error" accessibilityRole="alert" style={[styles.note, styles.errorText, { color: colors.error }]}>Last issue: {error}</Text>
      <Pressable testID="nearby-sync-retry" accessibilityRole="button" accessibilityLabel="Try sync again"
        accessibilityState={{ disabled }} disabled={disabled} onPress={onRetry} style={styles.linkButton}>
        <Text style={{ color: colors.primary }}>Try again</Text>
      </Pressable>
    </View>
  );
}

export function NearbySyncSettings() {
  const { colors } = useTheme();
  const [status, setStatus] = useState<NearbyStatus>(nearbySync.getStatus());
  const [invitation, setInvitation] = useState('');
  const [paste, setPaste] = useState('');
  const [deviceNameDraft, setDeviceNameDraft] = useState(nearbySync.getStatus().deviceName ?? '');
  const [renamePeer, setRenamePeer] = useState<Peer | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [working, setWorking] = useState(false);
  useEffect(() => nearbySync.subscribe(setStatus), []);
  useEffect(() => { setDeviceNameDraft(status.deviceName ?? ''); }, [status.deviceName]);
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
  const saveDeviceName = async () => {
    if (!deviceNameDraft.trim()) { Alert.alert('Device name', 'Enter a name for this device.'); return; }
    setWorking(true);
    try { await nearbySync.setDeviceName(deviceNameDraft); }
    catch (e) { Alert.alert('Could not save the device name', whatToTry(e)); }
    finally { setWorking(false); }
  };
  const openRename = (peer: Peer) => { setRenamePeer(peer); setRenameDraft(peer.alias ?? peer.name ?? ''); };
  const saveRename = async () => {
    if (!renamePeer) return;
    setWorking(true);
    try { await nearbySync.renamePeer(renamePeer.id, renameDraft); setRenamePeer(null); }
    catch (e) { Alert.alert('Could not rename the device', whatToTry(e)); }
    finally { setWorking(false); }
  };
  const manualSync = async (peer: string) => {
    setWorking(true);
    try { await nearbySync.syncPeer(peer); Alert.alert('Synced', 'Changes were exchanged securely.'); }
    catch (e) { Alert.alert('Could not sync', whatToTry(e)); }
    finally { setWorking(false); }
  };
  const retrySync = async () => {
    setWorking(true);
    try { await nearbySync.retrySync(); }
    catch (e) { Alert.alert('Could not sync', whatToTry(e)); }
    finally { setWorking(false); }
  };
  const forget = (peer: string) => Alert.alert('Unpair device?', 'This revokes access to future sync. Existing files remain on both devices.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Unpair', style: 'destructive', onPress: () =>
      nearbySync.unpair(peer).catch(e => Alert.alert('Could not unpair', whatToTry(e))) },
  ]);
  if (!nearbyAvailable) return null;
  const canJoin = canJoinPairing(working, paste);
  return (
    <View style={[styles.container, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.header}>
        <View style={styles.titleGroup}>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Offline device sync</Text>
          <Text style={[styles.description, { color: colors.textSecondary }]}>
            Encrypted, optional, no Internet, no password. Syncs chats, agents, projects, files, settings, learning, maps, notes and recordings. Credential sharing is separate and off by default.
          </Text>
        </View>
        <Switch accessibilityLabel="Offline device sync" testID="nearby-sync-toggle" disabled={working} value={status.enabled} onValueChange={onEnable} />
      </View>
      {status.enabled && <>
        <Text style={[styles.note, { color: colors.textSecondary }]}>
          Both devices must have Atlas open and share Wi-Fi or a hotspot. Locked chats and projects transfer only when available as PIN-sealed data. Temporary private chats and lock PINs never transfer. Credential sharing is optional; downloaded models and voices stay device-specific.
        </Text>
        <DeviceNameBox colors={colors} value={deviceNameDraft} saved={status.deviceName ?? ''} disabled={working}
          onChange={setDeviceNameDraft} onSave={() => { void saveDeviceName(); }} />
        <View style={styles.header}>
          <View style={styles.titleGroup}>
            <Text style={[styles.subtitle, { color: colors.text }]}>Share API credentials</Text>
            <Text style={[styles.description, { color: colors.textSecondary }]}>Off by default. Enable on both trusted devices to synchronize API keys securely.</Text>
          </View>
          <Switch accessibilityLabel="Share API credentials" testID="nearby-secrets-toggle" disabled={working} value={status.shareSecrets}
            onValueChange={(enabled) => { void nearbySync.setShareSecrets(enabled).catch(e => Alert.alert('Could not change credential sharing', whatToTry(e))); }} />
        </View>
        {status.pairingCheck && <PairingCheckPanel check={status.pairingCheck} onAnswer={(matches) => nearbySync.answerPairing(matches)} />}
        <Pressable testID="nearby-pair-button" accessibilityRole="button" accessibilityLabel="Show pairing QR code" accessibilityState={{ disabled: working }} style={[styles.button, { backgroundColor: colors.primary }]} disabled={working} onPress={onInvite}>
          <Text style={[styles.buttonText, { color: colors.onPrimary ?? ON_COLOR }]}>Show pairing QR code</Text>
        </Pressable>
        {invitation ? <InvitationCard invitation={invitation} onHide={() => setInvitation('')} /> : null}
        {qrScanAvailable && <ScanButton disabled={working} onPress={() => { void onScan(); }} />}
        <Text style={[styles.note, { color: colors.text }]}>Pairing link</Text>
        <TextInput testID="nearby-pair-link" value={paste} onChangeText={setPaste}
          secureTextEntry autoCapitalize="none" autoCorrect={false} accessibilityLabel="Atlantis pairing link"
          placeholder="Or paste an Atlantis pairing link" placeholderTextColor={colors.textMuted}
          style={[styles.input, { borderColor: colors.border, color: colors.text }]} />
        <Pressable testID="nearby-join-button" disabled={!canJoin} accessibilityRole="button" accessibilityLabel="Pair from pairing link" accessibilityState={{ disabled: !canJoin }}
          onPress={() => onPair(paste)} style={[styles.button, { backgroundColor: colors.primary }]}>
          <Text style={[styles.buttonText, { color: colors.onPrimary ?? ON_COLOR }]}>Pair from link</Text>
        </Pressable>
        <Text accessibilityRole="header" style={[styles.subtitle, { color: colors.text }]}>Trusted devices</Text>
        {status.peers.length === 0 && <EmptyState icon="smartphone" title="No devices paired yet" body="Tap Show pairing QR code above, then scan or paste the link on the other device to sync chats and settings." />}
        {status.peers.map(peer => <PeerRow key={peer.id} peer={peer} lastSync={status.peerLastSync[peer.id]} colors={colors} working={working}
          onRename={openRename} onSync={(id) => { void manualSync(id); }} onForget={forget} />)}
        {status.lastSync && <Text accessibilityLiveRegion="polite" style={[styles.note, { color: colors.textSecondary }]}>Last sync: {new Date(status.lastSync).toLocaleString()}</Text>}
        {status.lastRemoved && <Text testID="sync-removed" accessibilityLiveRegion="polite" style={[styles.note, { color: colors.textSecondary }]}>{status.lastRemoved}</Text>}
        {status.transfer && (
          <View testID="sync-transfer">
            <View accessibilityRole="progressbar" accessibilityLabel={status.transfer.receiving ? `Receiving ${status.transfer.label}` : `Sending ${status.transfer.label}`} accessibilityValue={{ min: 0, max: 100, now: status.transfer.percent }}>
              <Text style={[styles.note, { color: colors.textSecondary }]}>{status.transfer.receiving ? 'Receiving' : 'Sending'} {status.transfer.label}{status.transfer.receiving ? '' : ` (${status.transfer.doc} of ${status.transfer.docs})`}: {status.transfer.percent}%</Text>
            </View>
            {!status.transfer.receiving && <Pressable onPress={() => nearbySync.stopTransfer()} accessibilityRole="button" accessibilityLabel="Cancel sending" style={styles.linkButton} testID="sync-transfer-cancel"><Text style={{ color: colors.primary }}>Cancel sending</Text></Pressable>}
          </View>
        )}
        {status.syncing && <Text accessibilityLiveRegion="polite" style={[styles.note, { color: colors.textSecondary }]}>Synchronizing…</Text>}
        <SyncIssueRow error={status.lastError} working={working} syncing={status.syncing} onRetry={() => { void retrySync(); }} colors={colors} />
      </>}
      <RenameDialog peer={renamePeer} draft={renameDraft} disabled={working} onChange={setRenameDraft}
        onClose={() => setRenamePeer(null)} onSave={() => { void saveRename(); }} />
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
  button: { padding: 12, borderRadius: 8, alignItems: 'center', justifyContent: 'center', minHeight: SIZES.touchTarget },
  buttonText: { color: ON_COLOR, fontWeight: '400' },
  input: { borderWidth: 1, borderRadius: 8, padding: 10 },
  qrWrapper: { alignItems: 'center', gap: 8, padding: 10 },
  peerRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 14, paddingVertical: 5 },
  errorRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: SPACING.sm },
  errorText: { flex: 1, minWidth: 160 },
  peerInfo: { flex: 1, minWidth: 120 },
  nameBox: { gap: 6 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nameInput: { flex: 1, borderWidth: 1, borderRadius: 8, padding: 10, minHeight: SIZES.touchTarget },
  smallButton: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: 8, alignItems: 'center', justifyContent: 'center', minHeight: SIZES.touchTarget },
  linkButton: { minHeight: SIZES.touchTarget, justifyContent: 'center', paddingHorizontal: SPACING.xs },
  disabledButton: { opacity: 0.5 },
  modalScrim: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: MODAL_SCRIM },
  modalCard: { borderWidth: 1, borderRadius: 12, padding: 16, gap: 10, maxWidth: 480, width: '100%', alignSelf: 'center' },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 20, paddingTop: 4 },
});

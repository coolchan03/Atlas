/**
 * Settings screen for backup remote servers and API key pools (Hermes Agent style provider fallback). When the active
 * server fails in a way another server may get past, the same request is tried on the backup servers in this order.
 * Keys pasted into a server's pool are kept in the device keychain, never in plain storage or a backup.
 */
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { ScreenHeader } from '../components/ScreenHeader';
import { Button } from '../components/Button';
import { useRemoteServerStore } from '../stores/remoteServerStore';
import { useProviderFallbackStore, type FallbackTarget } from '../services/providerFallback';
import { getProviderKeys, resetKeyHealth, setProviderKeys } from '../services/credentials/keyPool';
import type { RemoteModel, RemoteServer } from '../types/remoteServer';

interface TargetCardProps {
  target: FallbackTarget;
  index: number;
  count: number;
  server?: RemoteServer;
  models: RemoteModel[];
  onChangeModel: (modelId: string) => void;
  onMove: (delta: number) => void;
  onRemove: () => void;
}

/** One backup entry: which server, which model, and its place in the try order. */
const TargetCard: React.FC<TargetCardProps> = ({ target, index, count, server, models, onChangeModel, onMove, onRemove }) => {
  const { colors } = useTheme();
  const [draft, setDraft] = useState(target.modelId ?? '');
  useEffect(() => { setDraft(target.modelId ?? ''); }, [target.modelId]);
  const inputStyle = [styles.input, { color: colors.text, borderColor: colors.border }];
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`backup-target-${index}`}>
      <Text style={[styles.title, { color: colors.text }]}>{index + 1}. {server ? server.name : 'Server not found'}</Text>
      {!server ? <Text style={[styles.note, { color: colors.error }]}>This remote server was removed. Remove this backup entry.</Text> : null}
      <TextInput value={draft} onChangeText={setDraft} placeholder="Model id (empty = first model the server lists)"
        placeholderTextColor={colors.textMuted} autoCapitalize="none" autoCorrect={false} style={inputStyle} testID={`backup-model-${index}`} />
      {models.length > 0 ? (
        <Text style={[styles.note, { color: colors.textSecondary }]}>Models this server lists: {models.slice(0, 5).map((m) => m.id).join(', ')}</Text>
      ) : (
        <Text style={[styles.note, { color: colors.textSecondary }]}>No models are listed for this server yet. In Remote servers, test it to load its models, or type the model id.</Text>
      )}
      <View style={styles.buttons}>
        <Button title="Save model" variant="outline" size="small" onPress={() => onChangeModel(draft.trim())} testID={`backup-save-model-${index}`} />
        <Button title="Up" variant="outline" size="small" disabled={index === 0} onPress={() => onMove(-1)} testID={`backup-up-${index}`} />
        <Button title="Down" variant="outline" size="small" disabled={index === count - 1} onPress={() => onMove(1)} testID={`backup-down-${index}`} />
        <Button title="Remove" variant="outline" size="small" onPress={onRemove} testID={`backup-remove-${index}`} />
      </View>
    </View>
  );
};

/** Add one remote server as a backup, with an optional model id. */
const AddBackupCard: React.FC<{ server: RemoteServer; models: RemoteModel[]; onAdd: (serverId: string, modelId: string) => boolean }> = ({ server, models, onAdd }) => {
  const { colors } = useTheme();
  const [model, setModel] = useState('');
  const [note, setNote] = useState('');
  const inputStyle = [styles.input, { color: colors.text, borderColor: colors.border }];
  const add = () => {
    const added = onAdd(server.id, model.trim());
    setNote(added ? `Added ${server.name}.` : `Could not add ${server.name}.`);
    if (added) setModel('');
  };
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`backup-add-${server.id}`}>
      <Text style={[styles.title, { color: colors.text }]}>{server.name}</Text>
      <Text style={[styles.note, { color: colors.textSecondary }]}>{server.endpoint}</Text>
      <TextInput value={model} onChangeText={setModel} placeholder="Model id (optional; empty uses the first model the server lists)"
        placeholderTextColor={colors.textMuted} autoCapitalize="none" autoCorrect={false} style={inputStyle} testID={`backup-add-model-${server.id}`} />
      {models.length > 0 ? <Text style={[styles.note, { color: colors.textSecondary }]}>Models: {models.slice(0, 5).map((m) => m.id).join(', ')}</Text> : null}
      <Button title="Add as backup" variant="outline" size="small" onPress={add} testID={`backup-add-button-${server.id}`} />
      {note ? <Text style={[styles.note, { color: colors.textSecondary }]} testID={`backup-add-note-${server.id}`}>{note}</Text> : null}
    </View>
  );
};

/** API keys for one server: saved in the secure store, tried in turn when a key is rejected or rate limited. */
const KeyPoolCard: React.FC<{ server: RemoteServer }> = ({ server }) => {
  const { colors } = useTheme();
  const [count, setCount] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const inputStyle = [styles.input, { color: colors.text, borderColor: colors.border }];

  useEffect(() => {
    let alive = true;
    void getProviderKeys(server.id).then((keys) => { if (alive) setCount(keys.length); }).catch(() => { if (alive) setNote('Could not read the saved keys.'); });
    return () => { alive = false; };
  }, [server.id]);

  const saveKeys = async () => {
    if (busy) return;
    setBusy(true);
    setNote('');
    try {
      const keys = await setProviderKeys(server.id, text);
      setCount(keys.length);
      setText('');
      setNote(`${keys.length} key${keys.length === 1 ? '' : 's'} saved in the secure store.`);
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'Could not save the keys in the secure store.');
    } finally {
      setBusy(false);
    }
  };

  const clearKeys = async () => {
    if (busy) return;
    setBusy(true);
    setNote('');
    try {
      await setProviderKeys(server.id, '');
      setCount(0);
      setText('');
      setNote('All keys for this server were removed.');
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'Could not remove the keys.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`key-pool-${server.id}`}>
      <Text style={[styles.title, { color: colors.text }]}>{server.name}</Text>
      <Text style={[styles.note, { color: colors.textSecondary }]} testID={`key-pool-count-${server.id}`}>
        {count === null ? 'Checking saved keys...' : `${count} key${count === 1 ? '' : 's'} saved in the secure store.`}
      </Text>
      <TextInput value={text} onChangeText={setText} placeholder="Paste API keys, separated by commas or new lines"
        placeholderTextColor={colors.textMuted} autoCapitalize="none" autoCorrect={false} multiline style={[inputStyle, styles.multiline]} testID={`key-pool-input-${server.id}`} />
      <View style={styles.buttons}>
        <Button title="Save keys" variant="outline" size="small" loading={busy} disabled={!text.trim()} onPress={() => { void saveKeys(); }} testID={`key-pool-save-${server.id}`} />
        <Button title="Clear keys" variant="outline" size="small" disabled={busy || !count} onPress={() => { void clearKeys(); }} testID={`key-pool-clear-${server.id}`} />
        <Button title="Reset cooldowns" variant="outline" size="small" disabled={busy} onPress={() => { resetKeyHealth(server.id); setNote('Key health was reset. Every saved key is tried again.'); }} testID={`key-pool-reset-${server.id}`} />
      </View>
      {note ? <Text style={[styles.note, { color: colors.textSecondary }]} testID={`key-pool-note-${server.id}`}>{note}</Text> : null}
    </View>
  );
};

/** Failover servers and API key pools, shared by the Models hub Backups tab and the full screen. */
export const BackupServersPanel: React.FC = () => {
  const { colors } = useTheme();
  const servers = useRemoteServerStore((s) => s.servers);
  const discovered = useRemoteServerStore((s) => s.discoveredModels);
  const activeServerId = useRemoteServerStore((s) => s.activeServerId);
  const enabled = useProviderFallbackStore((s) => s.enabled);
  const targets = useProviderFallbackStore((s) => s.targets);
  const [note, setNote] = useState('');
  const activeName = servers.find((s) => s.id === activeServerId)?.name ?? '';

  const addBackup = (serverId: string, modelId: string): boolean => {
    const current = useProviderFallbackStore.getState().targets;
    const name = servers.find((s) => s.id === serverId)?.name ?? 'That server';
    const already = current.some((t) => t.serverId === serverId && (t.modelId ?? '') === modelId);
    if (already) { setNote(`${name} with that model is already a backup.`); return false; }
    useProviderFallbackStore.getState().addTarget({ serverId, ...(modelId ? { modelId } : {}) });
    setNote('');
    return true;
  };

  return (
    <View style={styles.panel} testID="backup-servers-panel">
      <Text style={[styles.note, { color: colors.textSecondary }]}>
        When the active remote server fails because of a bad key, rate limit, quota, network or server error, Atlantis
        tries the same request on the next server in this list. A request that already showed part of an answer is never
        retried. Server addresses come from Models &gt; Providers &gt; Remote servers; keys you add here stay in the device&apos;s secure store.
        This is not a chat or file backup; use Backup &amp; sync for those.
      </Text>
        <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          <View style={styles.row}>
            <Text style={[styles.title, { color: colors.text }]}>Try backup servers when the active server fails</Text>
            <Switch value={enabled} onValueChange={(v) => useProviderFallbackStore.getState().setEnabled(v)}
              accessibilityLabel="Use backup servers" testID="backup-enabled"
              trackColor={{ false: colors.border, true: `${colors.primary}80` }}
              thumbColor={enabled ? colors.primary : colors.textMuted} />
          </View>
          <Text style={[styles.note, { color: colors.textSecondary }]}>
            {activeName ? `Active server: ${activeName}.` : 'No remote server is active. Backups are used only while a remote server is active.'}
          </Text>
        </View>

        <Text style={[styles.section, { color: colors.text }]}>Backup order ({targets.length})</Text>
        {targets.length === 0 ? <Text style={[styles.note, { color: colors.textSecondary }]} testID="backup-empty">No backup servers yet. Add one below.</Text> : null}
        {targets.map((target, index) => (
          <TargetCard
            key={`${target.serverId}-${index}`}
            target={target}
            index={index}
            count={targets.length}
            server={servers.find((s) => s.id === target.serverId)}
            models={discovered[target.serverId] ?? []}
            onChangeModel={(modelId) => {
              const next = useProviderFallbackStore.getState().targets.map((t, i) => (
                i === index ? { serverId: t.serverId, ...(modelId ? { modelId } : {}) } : t
              ));
              useProviderFallbackStore.getState().setTargets(next);
              setNote('Backup model saved.');
            }}
            onMove={(delta) => useProviderFallbackStore.getState().moveTarget(index, delta)}
            onRemove={() => useProviderFallbackStore.getState().removeTarget(index)}
          />
        ))}
        {note ? <Text style={[styles.note, { color: colors.textSecondary }]} testID="backup-note">{note}</Text> : null}

        <Text style={[styles.section, { color: colors.text }]}>Add a backup server</Text>
        {servers.length === 0 ? (
          <Text style={[styles.note, { color: colors.textSecondary }]} testID="backup-no-servers">No remote servers are set up yet. Add one under Models &gt; Providers &gt; Remote servers first.</Text>
        ) : null}
        {servers.map((server) => (
          <AddBackupCard key={server.id} server={server} models={discovered[server.id] ?? []} onAdd={addBackup} />
        ))}

        <Text style={[styles.section, { color: colors.text }]}>API key pools</Text>
        <Text style={[styles.note, { color: colors.textSecondary }]}>
          Add more than one key to a server to rotate keys. A rejected or rate-limited key is skipped and the next usable
          key is tried before Atlantis moves to another server. Keys are never shown again after saving.
        </Text>
        {servers.map((server) => <KeyPoolCard key={server.id} server={server} />)}
    </View>
  );
};

/** Full screen for failover servers and API key pools. */
export const BackupServersScreen: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const { colors } = useTheme();
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={embedded ? [] : ['top', 'bottom']} testID="backup-servers-screen">
      {!embedded && <ScreenHeader title="Failover and API keys" />}
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <BackupServersPanel />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  panel: { gap: SPACING.sm },
  content: { padding: SPACING.lg, paddingBottom: SPACING.xxl * 2, gap: SPACING.sm },
  card: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, gap: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm, minHeight: SIZES.touchTarget },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  section: { ...TYPOGRAPHY.body, marginTop: SPACING.sm },
  title: { ...TYPOGRAPHY.body, flexShrink: 1 },
  note: { ...TYPOGRAPHY.bodySmall },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: 8, padding: SPACING.md, minHeight: SIZES.touchTarget },
  multiline: { minHeight: 80, textAlignVertical: 'top' },
});

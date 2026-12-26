/**
 * Settings screen for saved SSH hosts. Atlantis uses OpenSSH on the Windows computer to run commands and send or fetch
 * files over SFTP. A host logs in with a key file or a password saved in the device keychain; the password is never
 * stored in the host list, shown in the chat, or put in the command line. Other builds show a clear "needs Windows" note.
 */
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { ScreenHeader } from '../components/ScreenHeader';
import { Button } from '../components/Button';
import { ActionGateNotice, useActionGate } from '../components/ActionGate';
import { useScreenGuard } from '../platform/actionReadiness';
import {
  SSH_NEEDS_WINDOWS, SSH_PASSWORD_NEEDS_UPDATE, shellEnvAvailable, sshRunnerAvailable, sshTest, useSshHosts,
  type SshAuthMode, type SshHost,
} from '../remote/sshClient';
import { clearSshPassword, loadSshPassword, saveSshPassword } from '../remote/sshSecrets';

const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error || 'Unknown error'));

/** One saved host: login mode, test, password actions and remove. */
const HostCard: React.FC<{ host: SshHost }> = ({ host }) => {
  const { colors } = useTheme();
  const [saved, setSaved] = useState<boolean | null>(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const passwordMode = host.auth === 'password';
  const inputStyle = [styles.input, { color: colors.text, borderColor: colors.border }];

  useEffect(() => {
    let alive = true;
    void loadSshPassword(host.id).then((value) => { if (alive) setSaved(!!value); }).catch(() => { if (alive) setSaved(false); });
    return () => { alive = false; };
  }, [host.id]);

  const test = async () => {
    if (busy) return;
    setBusy(true);
    setNote('Testing the connection...');
    try {
      const message = await sshTest(host);
      setNote(message);
    } catch (error) {
      setNote(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const testGate = useActionGate({ screen: 'SshHosts', action: 'test-host', onPress: test, disabled: busy });

  const storePassword = async () => {
    if (busy) return;
    if (!password.trim()) { setNote('Type the password first. It is saved in the secure store, not in the host list.'); return; }
    setBusy(true);
    setNote('');
    try {
      await saveSshPassword(host.id, password);
      setSaved(true);
      setPassword('');
      setNote('Password saved in the secure store. It is not shown again.');
    } catch (error) {
      setNote(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const removePassword = async () => {
    if (busy) return;
    setBusy(true);
    setNote('');
    try {
      await clearSshPassword(host.id);
      setSaved(false);
      setNote('Saved password removed. Test the host after saving a new password or switching to key login.');
    } catch (error) {
      setNote(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const switchToKeyLogin = async () => {
    if (busy) return;
    setBusy(true);
    try {
      useSshHosts.getState().updateHost(host.id, { name: host.name, host: host.host, port: host.port, user: host.user, identityFile: '', auth: 'key' });
      if (saved) {
        await clearSshPassword(host.id);
        setSaved(false);
        setNote('Switched to key login. The saved password was removed.');
      } else {
        setNote('Switched to key login.');
      }
    } catch (error) {
      setNote(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`ssh-host-${host.id}`}>
      <Text style={[styles.title, { color: colors.text }]}>{host.name}</Text>
      <Text style={[styles.note, { color: colors.textSecondary }]}>{host.user}@{host.host}:{host.port} | {passwordMode ? 'Password login' : 'Key login'}</Text>
      {!passwordMode ? (
        <Text style={[styles.note, { color: colors.textSecondary }]}>{host.identityFile ? `Key file: ${host.identityFile}` : 'Uses the SSH agent or the default key on the Windows PC.'}</Text>
      ) : (
        <>
          <Text style={[styles.note, { color: colors.textSecondary }]} testID={`ssh-password-state-${host.id}`}>
            {saved === null ? 'Checking the secure store...' : saved ? 'A password is saved in the secure store.' : 'No password is saved for this host yet.'}
          </Text>
          <TextInput value={password} onChangeText={setPassword} placeholder="Password (saved in the secure store)" placeholderTextColor={colors.textMuted}
            secureTextEntry autoCapitalize="none" autoCorrect={false} style={inputStyle} testID={`ssh-password-input-${host.id}`} />
          <View style={styles.buttons}>
            <Button title="Save password" size="small" variant="outline" loading={busy} onPress={() => { void storePassword(); }} testID={`ssh-password-save-${host.id}`} />
            {saved ? <Button title="Remove password" size="small" variant="outline" onPress={() => { void removePassword(); }} testID={`ssh-password-remove-${host.id}`} /> : null}
            <Button title="Use key login" size="small" variant="outline" disabled={busy} onPress={() => { void switchToKeyLogin(); }} testID={`ssh-use-key-${host.id}`} />
          </View>
        </>
      )}
      <View style={styles.buttons}>
        <Button title="Test" size="small" onPress={testGate.onPress} loading={busy} testID={`ssh-test-${host.id}`} />
        <Button title="Remove host" size="small" variant="outline" onPress={() => { useSshHosts.getState().removeHost(host.id); }} testID={`ssh-remove-${host.id}`} />
      </View>
      <ActionGateNotice message={testGate.notice} testID={`ssh-test-gate-${host.id}`} />
      {note ? <Text style={[styles.note, { color: colors.textSecondary }]} testID={`ssh-host-note-${host.id}`}>{note}</Text> : null}
    </View>
  );
};

/** Settings screen for SSH hosts, password login and SFTP access. */
export const SshHostsScreen: React.FC = () => {
  const { colors } = useTheme();
  const hosts = useSshHosts((s) => s.hosts);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [port, setPort] = useState('22');
  const [user, setUser] = useState('');
  const [auth, setAuth] = useState<SshAuthMode>('key');
  const [identityFile, setIdentityFile] = useState('');
  const [password, setPassword] = useState('');
  const [note, setNote] = useState('');
  const onWindows = sshRunnerAvailable();
  const envReady = shellEnvAvailable();

  const add = async () => {
    setNote('');
    if (auth === 'password' && !password.trim()) {
      setNote('Type a password for a password host. It is saved in the secure store, not in the host list.');
      return;
    }
    let created: SshHost | null = null;
    try {
      created = useSshHosts.getState().addHost({
        name, host: address, port: Number(port), user, identityFile: auth === 'key' ? identityFile : '', auth,
      });
      if (auth === 'password') {
        try {
          await saveSshPassword(created.id, password);
        } catch (error) {
          useSshHosts.getState().removeHost(created.id);
          setNote(errorText(error));
          return;
        }
      }
      setName('');
      setAddress('');
      setPort('22');
      setUser('');
      setIdentityFile('');
      setPassword('');
      setNote(auth === 'password' ? 'Host added with a saved password.' : 'Host added. Test it to check the connection.');
    } catch (error) {
      setNote(errorText(error));
    }
  };

  const addGate = useActionGate({ screen: 'SshHosts', action: 'add-host', onPress: add });
  const screenGuard = useScreenGuard('SshHosts');
  const inputStyle = [styles.input, { color: colors.text, borderColor: colors.border }];
  if (screenGuard.checked && !screenGuard.allowed) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']} testID="ssh-hosts-screen">
        <ScreenHeader title="SSH hosts" />
        <View style={styles.content}>
          <ActionGateNotice message={screenGuard.notice || screenGuard.reason} testID="ssh-hosts-blocked" />
        </View>
      </SafeAreaView>
    );
  }
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']} testID="ssh-hosts-screen">
      <ScreenHeader title="SSH hosts" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.note, { color: colors.textSecondary }]}>
          Save remote computers for the assistant to use with SSH tools: run a command (ssh_exec) or send and fetch files
          with SFTP (ssh_transfer: upload, download, list a folder, make a folder). Every action asks for your approval first.
          Hosts log in with a key file or a password saved in this device&apos;s secure store. Passwords are never kept in the
          host list, shown in chat, or put in the command line.
        </Text>
        {!onWindows ? <Text style={[styles.warn, { color: colors.error }]} testID="ssh-needs-windows">{SSH_NEEDS_WINDOWS}</Text> : null}
        {!envReady ? <Text style={[styles.warn, { color: colors.error }]} testID="ssh-password-needs-update">{SSH_PASSWORD_NEEDS_UPDATE}</Text> : null}

        <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          <Text style={[styles.title, { color: colors.text }]}>Add an SSH host</Text>
          <TextInput value={name} onChangeText={setName} placeholder="Name, for example Build server" placeholderTextColor={colors.textMuted} style={inputStyle} testID="ssh-name" />
          <TextInput value={address} onChangeText={setAddress} placeholder="Host name or IP address" placeholderTextColor={colors.textMuted}
            autoCapitalize="none" autoCorrect={false} style={inputStyle} testID="ssh-address" />
          <TextInput value={port} onChangeText={setPort} placeholder="Port (22)" placeholderTextColor={colors.textMuted} keyboardType="number-pad" style={inputStyle} testID="ssh-port" />
          <TextInput value={user} onChangeText={setUser} placeholder="User name" placeholderTextColor={colors.textMuted}
            autoCapitalize="none" autoCorrect={false} style={inputStyle} testID="ssh-user" />
          <Text style={[styles.note, { color: colors.textSecondary }]}>Login mode</Text>
          <View style={styles.buttons}>
            <Button title="Key file" size="small" variant="outline" active={auth === 'key'} onPress={() => setAuth('key')} testID="ssh-auth-key" />
            <Button title="Password" size="small" variant="outline" active={auth === 'password'} onPress={() => setAuth('password')} testID="ssh-auth-password" />
          </View>
          {auth === 'key' ? (
            <TextInput value={identityFile} onChangeText={setIdentityFile} placeholder="Key file path, e.g. C:\Users\me\.ssh\id_ed25519 (empty = default key or agent)"
              placeholderTextColor={colors.textMuted} autoCapitalize="none" autoCorrect={false} style={inputStyle} testID="ssh-key-file" />
          ) : (
            <>
              <TextInput value={password} onChangeText={setPassword} placeholder="Password (saved in the secure store)" placeholderTextColor={colors.textMuted}
                secureTextEntry autoCapitalize="none" autoCorrect={false} style={inputStyle} testID="ssh-password" />
              <Text style={[styles.note, { color: colors.textSecondary }]}>{envReady ? 'The password is passed to OpenSSH in a private environment variable and is never in the command line.' : SSH_PASSWORD_NEEDS_UPDATE}</Text>
            </>
          )}
          <Button title="Add host" onPress={addGate.onPress} testID="ssh-add" />
          <ActionGateNotice message={addGate.notice} testID="ssh-add-gate" />
          {note ? <Text style={[styles.note, { color: colors.textSecondary }]} testID="ssh-note">{note}</Text> : null}
        </View>

        <Text style={[styles.section, { color: colors.text }]}>Saved hosts ({hosts.length})</Text>
        {hosts.length === 0 ? <Text style={[styles.note, { color: colors.textSecondary }]} testID="ssh-empty">No SSH hosts yet.</Text> : null}
        {hosts.map((host) => <HostCard key={host.id} host={host} />)}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: SPACING.lg, paddingBottom: SPACING.xxl * 2, gap: SPACING.sm },
  card: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, gap: SPACING.sm },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  section: { ...TYPOGRAPHY.body, marginTop: SPACING.sm },
  title: { ...TYPOGRAPHY.body },
  note: { ...TYPOGRAPHY.bodySmall },
  warn: { ...TYPOGRAPHY.bodySmall },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: 8, padding: SPACING.md, minHeight: SIZES.touchTarget },
});

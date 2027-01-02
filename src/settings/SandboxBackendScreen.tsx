/**
 * Settings screen for where run_code runs a program: the built-in on-device sandbox, Docker on the Windows PC, or an
 * interpreter on a saved SSH host. The choice is saved on this device. Docker and SSH need the Windows desktop app and
 * cannot be chosen on a build that cannot run them, so run_code never points at a backend that is guaranteed to fail.
 */
import React from 'react';
import { ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { ScreenHeader } from '../components/ScreenHeader';
import { Button } from '../components/Button';
import {
  DOCKER_NEEDS_WINDOWS, SANDBOX_BACKENDS, SSH_NEEDS_WINDOWS, useSandboxBackends, type SandboxBackendId,
} from '../services/sandbox/sandboxBackends';
import { useSshHosts } from '../remote/sshClient';

const hasDesktopShell = (): boolean =>
  typeof (globalThis as { atlasHost?: { shell?: { run?: unknown } } }).atlasHost?.shell?.run === 'function';

const needsWindows = (id: SandboxBackendId): boolean => id === 'docker' || id === 'ssh';

/** Settings screen for the code sandbox backend. */
export const SandboxBackendScreen: React.FC = () => {
  const { colors } = useTheme();
  const backend = useSandboxBackends((s) => s.backend);
  const sshHost = useSandboxBackends((s) => s.sshHost);
  const online = useSandboxBackends((s) => s.onlineCompilers);
  const hosts = useSshHosts((s) => s.hosts);
  const onWindows = hasDesktopShell();
  const selectedHost = hosts.find((h) => h.id === sshHost || h.name.toLowerCase() === sshHost.toLowerCase());
  const backendUnavailable = needsWindows(backend) && !onWindows;
  const unavailableNote = backend === 'docker' ? DOCKER_NEEDS_WINDOWS : backend === 'ssh' ? SSH_NEEDS_WINDOWS : '';

  const choose = (id: SandboxBackendId) => {
    if (needsWindows(id) && !onWindows) return;
    useSandboxBackends.getState().setBackend(id);
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']} testID="sandbox-screen">
      <ScreenHeader title="Code sandbox" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.note, { color: colors.textSecondary }]}>
          Choose where the assistant runs JavaScript and Python programs with run_code. Other languages are set below. Test suites and saved suites always stay in the built-in sandbox. {onWindows ? ' Docker and SSH run only JavaScript and Python.' : ''}
        </Text>

        {SANDBOX_BACKENDS.filter((item) => onWindows || !needsWindows(item.id as SandboxBackendId)).map((item) => {
          const selected = item.id === backend;
          return (
            <TouchableOpacity
              key={item.id}
              onPress={() => choose(item.id as SandboxBackendId)}
              style={[styles.card, { borderColor: selected ? colors.primary : colors.border, backgroundColor: colors.surface } ]}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              testID={`sandbox-backend-${item.id}`}
            >
              <Text style={[styles.title, { color: colors.text }]}>{item.name}{selected ? ' (in use)' : ''}</Text>
              <Text style={[styles.note, { color: colors.textSecondary }]}>{item.note}</Text>
            </TouchableOpacity>
          );
        })}
        <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          <View style={styles.row}>
            <Text style={[styles.title, styles.grow, { color: colors.text }]}>Online compilers</Text>
            <Switch accessibilityLabel="Online compilers" value={online} onValueChange={(on) => useSandboxBackends.getState().setOnlineCompilers(on)} testID="sandbox-online" />
          </View>
          <Text style={[styles.note, { color: colors.textSecondary }]}>
            Runs Rust, Java, Kotlin, Dart, Go, C, C++, C# and Swift. Each program and its input are sent to Compiler Explorer (godbolt.org), so do not include passwords or private data. Off-grid mode blocks it.
          </Text>
        </View>
        {backendUnavailable ? (
          <View style={[styles.card, { borderColor: colors.error, backgroundColor: colors.surface }]}>
            <Text style={[styles.note, { color: colors.error }]} testID="sandbox-note">{unavailableNote}</Text>
            <Text style={[styles.note, { color: colors.textSecondary }]} testID="sandbox-windows-note">
              This backend needs the Atlantis app for Windows. Switch to the built-in sandbox here.
            </Text>
            <Button title="Use built-in sandbox" variant="outline" size="small" onPress={() => useSandboxBackends.getState().setBackend('local')} testID="sandbox-use-local" />
          </View>
        ) : null}

        {backend === 'docker' && onWindows ? (
          <Text style={[styles.note, { color: colors.textSecondary }]} testID="sandbox-docker-note">
            Docker runs each program in a throwaway container. The container can use the network. Docker Desktop must be open on this PC.
          </Text>
        ) : null}

        {backend === 'ssh' ? (
          <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
            <Text style={[styles.title, { color: colors.text }]}>SSH host for the sandbox</Text>
            <Text style={[styles.note, { color: colors.textSecondary }]}>The program runs on this saved host through the OpenSSH client on the Windows computer. Key and saved-password hosts both work in the updated Windows app.</Text>
            {hosts.length === 0 ? (
              <Text style={[styles.note, { color: colors.textSecondary }]} testID="sandbox-no-hosts">No SSH hosts are saved yet. Add one in Settings &gt; Tools &amp; Permissions &gt; SSH hosts.</Text>
            ) : null}
            {hosts.map((host) => {
              const selected = host.id === sshHost || host.name === sshHost;
              return (
                <TouchableOpacity
                  key={host.id}
                  onPress={() => useSandboxBackends.getState().setSshHost(host.id)}
                  style={[styles.host, { borderColor: selected ? colors.primary : colors.border }]}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  testID={`sandbox-ssh-host-${host.id}`}
                >
                  <Text style={[styles.title, { color: colors.text }]}>{host.name}{selected ? ' (in use)' : ''}</Text>
                  <Text style={[styles.note, { color: colors.textSecondary }]}>{host.user}@{host.host}:{host.port} | {host.auth === 'password' ? 'Password login' : 'Key login'}</Text>
                </TouchableOpacity>
              );
            })}
            {sshHost && !selectedHost ? (
              <Text style={[styles.note, { color: colors.error }]} testID="sandbox-missing-host">The saved host &quot;{sshHost}&quot; was removed. Choose another host, or the run_code SSH backend will stop with a clear error.</Text>
            ) : null}
            {!onWindows ? (
              <Text style={[styles.note, { color: colors.error }]} testID="sandbox-ssh-windows-note">SSH sandbox needs the Atlantis app for Windows with the built-in OpenSSH client. Switch to the built-in sandbox on this build.</Text>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: SPACING.lg, paddingBottom: SPACING.xxl * 2, gap: SPACING.sm },
  card: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, gap: SPACING.sm },
  host: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm, gap: SPACING.xs, minHeight: SIZES.touchTarget },
  title: { ...TYPOGRAPHY.body },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  grow: { flex: 1 },
  note: { ...TYPOGRAPHY.bodySmall },
});

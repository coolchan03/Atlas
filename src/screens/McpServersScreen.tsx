import React, { useRef, useState } from 'react';
import { uniqueName } from '../utils/uniqueName';
import { ActivityIndicator, Alert, ScrollView, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { useNavigation } from '@react-navigation/native';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { SPACING, TYPOGRAPHY , FONT_SIZE } from '../constants';
import { SIZES } from '../design/tokens';
import { useWideLayout } from '../hooks/useWideLayout';
import { useMcpStore, type McpServer } from '../stores/mcpStore';
import { parseMcpConfig } from '../mcp/client';
import { McpCatalogCard } from '../mcp/McpCatalogCard';
import { AccountingAppsCard } from '../mcp/AccountingAppsCard';
import { desktopStdioAvailable } from '../mcp/stdio';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { loadGitHubToken } from '../services/github/githubToken';
import { mcpServerCredentialNeed } from '../services/mcp/credentialGate';
import { ActionGateNotice, useActionGate } from '../components/ActionGate';
import { useScreenGuard } from '../platform/actionReadiness';
import { ExternalLinkFeedback, useExternalLink } from '../components/ExternalLinkFeedback';
import { currentTarget } from '../platform/featureSupport';
import { ConnectButton } from '../connect/ConnectButton';

// A server that runs a local command only works in the Windows app, so only it mentions them.
const onWindows = currentTarget() === 'windows';
const LOCAL_NOTE = onWindows ? ' A server that runs a local command is added with the JSON import below.' : '';
const JSON_LOCAL_NOTE = onWindows ? ' Local command servers (command, args, env) are added too.' : '';

function statusText(server: McpServer): string {
  if (server.status === 'new') return 'Not checked yet';
  if (server.status === 'error') return `Could not connect: ${server.error || 'unknown error'}`;
  const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;
  const extra = [server.resources?.length ? count(server.resources.length, 'resource') : '',
    server.prompts?.length ? count(server.prompts.length, 'prompt') : ''].filter(Boolean).join(' · ');
  return ['Connected', count(server.tools.length, 'tool'), extra].filter(Boolean).join(' · ');
}

/** How the server is reached: a web address, or a command the Windows app runs. */
function addressText(server: McpServer): string {
  if (server.command) return `Local: ${[server.command, ...(server.args ?? [])].join(' ')}`;
  return server.url;
}

/** One connected MCP server: on/off, its tools, refresh and remove. */
// eslint-disable-next-line complexity -- one card renders status, lists, actions and the token box.
const ServerCard: React.FC<{ server: McpServer; colors: ThemeColors; busy: boolean; onToggle: (on: boolean) => void; onRefresh: () => void; onRemove: () => void; onTokenChange: (token: string) => void; onSignIn: () => void; onToolToggle: (toolName: string, on: boolean) => void; onGitHubReuse: (on: boolean) => void }> = ({ server, colors, busy, onToggle, onRefresh, onRemove, onTokenChange, onSignIn, onToolToggle, onGitHubReuse }) => {
  const styles = useThemedStyles(createStyles);
  const [tokenOpen, setTokenOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [newToken, setNewToken] = useState('');
  const keyLink = useExternalLink();
  const off = new Set(server.disabledTools ?? []);
  const toolNames = server.tools.slice(0, 12).map((t) => t.name).join(', ');
  const resourceNames = (server.resources ?? []).slice(0, 8).map((r) => r.name || r.uri).join(', ');
  const promptNames = (server.prompts ?? []).slice(0, 8).map((p) => p.name).join(', ');
  const need = mcpServerCredentialNeed(server);
  const blockedOn = need.needed && !server.enabled;
  const pendingOn = useRef(false);
  const toggleGate = useActionGate({
    screen: 'McpServers', action: server.command ? 'add-local-command' : 'connect-server',
    onPress: () => onToggle(pendingOn.current), disabled: busy || blockedOn,
  });
  const requestToggle = (next: boolean) => { pendingOn.current = next; toggleGate.onPress(); };
  return (
    <View style={styles.card} testID={`mcp-server-${server.id}`}>
      <View style={styles.row}>
        <View style={styles.grow}>
          <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={1}>{server.name}</Text>
          <Text style={[styles.note, { color: colors.textSecondary }]} numberOfLines={1}>{addressText(server)}</Text>
        </View>
        <Switch
          value={server.enabled}
          disabled={busy || blockedOn}
          onValueChange={requestToggle}
          testID={`mcp-toggle-${server.id}`}
          accessibilityLabel={`${server.enabled ? 'Turn off' : 'Turn on'} ${server.name}`}
          accessibilityState={{ disabled: busy || blockedOn, checked: server.enabled }}
          trackColor={{ false: colors.border, true: `${colors.primary}80` }}
          thumbColor={server.enabled ? colors.primary : colors.textMuted}
        />
      </View>
      <View style={styles.row}>
        {busy ? <ActivityIndicator size="small" color={colors.primary} /> : <Icon name={server.status === 'ok' ? 'check-circle' : server.status === 'error' ? 'alert-circle' : 'help-circle'} size={14} color={server.status === 'error' ? colors.error : colors.textMuted} />}
        <Text style={[styles.note, { color: server.status === 'error' ? colors.error : colors.textSecondary }]} testID={`mcp-status-${server.id}`}>{statusText(server)}</Text>
      </View>
      <ActionGateNotice message={toggleGate.notice} testID={`mcp-toggle-gate-${server.id}`} />
      {need.needed ? (
        <View style={styles.credentialBox} testID={`mcp-credential-needed-${server.id}`}>
          <Text style={[styles.note, { color: colors.error }]}>{need.note}</Text>
          {need.getKeyUrl ? (
            <TouchableOpacity style={styles.keyLink} onPress={() => { void keyLink.open(need.getKeyUrl); }} accessibilityRole="link" accessibilityLabel={need.getKeyLabel ?? 'Get an API key'} testID={`mcp-get-key-${server.id}`} >
              <Icon name="external-link" size={15} color={colors.primary} />
              <Text style={[styles.note, { color: colors.primary }]}>{need.getKeyLabel ?? 'Get an API key'}</Text>
            </TouchableOpacity>
          ) : null}
          <ExternalLinkFeedback link={keyLink} url={need.getKeyUrl} testID={`mcp-get-key-${server.id}`} />
        </View>
      ) : null}
      {server.credentialRef === 'github-token' && (
        <View style={styles.tokenBox} testID={`mcp-github-reuse-row-${server.id}`}>
          <View style={styles.row}>
            <View style={styles.grow}>
              <Text style={[styles.note, { color: colors.text }]}>Use saved GitHub token</Text>
              <Text style={[styles.note, { color: colors.textMuted }]}>Reads the GitHub token from secure storage only while this is on. The token is not copied into chat text, logs or exports.</Text>
            </View>
            <Switch
              value={!!server.githubReuseAllowed}
              onValueChange={onGitHubReuse}
              testID={`mcp-github-reuse-${server.id}`}
              accessibilityLabel={`Use saved GitHub token for ${server.name}`}
              trackColor={{ false: colors.border, true: `${colors.primary}80` }}
              thumbColor={server.githubReuseAllowed ? colors.primary : colors.textMuted}
            />
          </View>
        </View>
      )}
      {!!toolNames && <Text style={[styles.note, { color: colors.textMuted }]} numberOfLines={3}>Tools: {toolNames}{server.tools.length > 12 ? ` and ${server.tools.length - 12} more` : ''}{off.size ? ` (${off.size} off)` : ''}</Text>}
      {!!resourceNames && <Text style={[styles.note, { color: colors.textMuted }]} numberOfLines={2} testID={`mcp-resources-${server.id}`}>Resources: {resourceNames}{(server.resources?.length ?? 0) > 8 ? ' and more' : ''}</Text>}
      {!!promptNames && <Text style={[styles.note, { color: colors.textMuted }]} numberOfLines={2} testID={`mcp-prompts-${server.id}`}>Prompts: {promptNames}{(server.prompts?.length ?? 0) > 8 ? ' and more' : ''}</Text>}
      <View style={styles.actions}>
        <TouchableOpacity style={styles.smallButton} onPress={onRefresh} testID={`mcp-refresh-${server.id}`} accessibilityRole="button" accessibilityLabel={`Check ${server.name} again`}>
          <Icon name="refresh-cw" size={14} color={colors.primary} />
          <Text style={[styles.smallButtonText, { color: colors.primary }]}>Check again</Text>
        </TouchableOpacity>
        {server.tools.length > 0 && <TouchableOpacity style={styles.smallButton} onPress={() => setToolsOpen((v) => !v)} testID={`mcp-tools-toggle-${server.id}`} accessibilityRole="button" accessibilityLabel={`${toolsOpen ? 'Hide' : 'Choose'} tools for ${server.name}`}>
          <Icon name="check-square" size={14} color={colors.primary} />
          <Text style={[styles.smallButtonText, { color: colors.primary }]}>{toolsOpen ? 'Hide tools' : 'Choose tools'}</Text>
        </TouchableOpacity>}
        {!server.command && <TouchableOpacity style={styles.smallButton} onPress={onSignIn} testID={`mcp-oauth-${server.id}`} accessibilityRole="button" accessibilityLabel={`Sign in to ${server.name} in your browser`}>
          <Icon name="log-in" size={14} color={colors.primary} />
          <Text style={[styles.smallButtonText, { color: colors.primary }]}>{server.token ? 'Sign in again' : 'Sign in'}</Text>
        </TouchableOpacity>}
        {!server.command && <TouchableOpacity style={styles.smallButton} onPress={() => setTokenOpen((v) => !v)} testID={`mcp-token-toggle-${server.id}`} accessibilityRole="button" accessibilityLabel={`Change token for ${server.name}`}>
          <Icon name="key" size={14} color={colors.primary} />
          <Text style={[styles.smallButtonText, { color: colors.primary }]}>{tokenOpen ? 'Cancel token change' : 'Change token'}</Text>
        </TouchableOpacity>}
        <TouchableOpacity style={styles.smallButton} onPress={onRemove} testID={`mcp-remove-${server.id}`} accessibilityRole="button" accessibilityLabel={`Remove ${server.name}`}>
          <Icon name="trash-2" size={14} color={colors.error} />
          <Text style={[styles.smallButtonText, { color: colors.error }]}>Remove</Text>
        </TouchableOpacity>
      </View>
      {toolsOpen && (
        <View style={styles.tokenBox} testID={`mcp-tools-${server.id}`}>
          <Text style={[styles.note, { color: colors.textSecondary }]}>Turn off any tool you do not want the assistant to use. Off tools are left out of chats and their saved approvals are cleared.</Text>
          {server.tools.map((tool) => {
            const on = !off.has(tool.name);
            return (
              <View key={tool.name} style={styles.row}>
                <View style={styles.grow}>
                  <Text style={[styles.note, { color: colors.text }]} numberOfLines={1}>{tool.name}</Text>
                  {!!tool.description && <Text style={[styles.note, { color: colors.textMuted }]} numberOfLines={1}>{tool.description}</Text>}
                </View>
                <Switch
                  value={on}
                  onValueChange={(next) => onToolToggle(tool.name, next)}
                  testID={`mcp-tool-toggle-${server.id}-${tool.name}`}
                  accessibilityLabel={`${on ? 'Turn off' : 'Turn on'} ${tool.name}`}
                  trackColor={{ false: colors.border, true: `${colors.primary}80` }}
                  thumbColor={on ? colors.primary : colors.textMuted}
                />
              </View>
            );
          })}
        </View>
      )}
      {tokenOpen && (
        <View style={styles.tokenBox}>
          <TextInput value={newToken} onChangeText={setNewToken} placeholder="New token (leave empty to remove it)" placeholderTextColor={colors.textMuted} autoCapitalize="none" autoCorrect={false} secureTextEntry accessibilityLabel="New access token" style={[styles.input, { color: colors.text, borderColor: colors.border }]} testID={`mcp-token-input-${server.id}`} />
          <Text style={[styles.note, { color: colors.textMuted }]}>A new token clears every saved approval for this server's tools.</Text>
          <TouchableOpacity style={styles.smallButton} onPress={() => { onTokenChange(newToken); setNewToken(''); setTokenOpen(false); }} testID={`mcp-token-save-${server.id}`} accessibilityRole="button" accessibilityLabel={`Save token for ${server.name}`}>
            <Icon name="save" size={14} color={colors.primary} />
            <Text style={[styles.smallButtonText, { color: colors.primary }]}>Save token</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
};

/**
 * MCP servers: connect tool servers other AI apps use. A server lists its tools; the chat can then call them, and
 * every call asks the person first. Works on phone, tablet and desktop (one readable column on wide screens).
 */
export const McpServersScreen: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const wide = useWideLayout();
  const servers = useMcpStore((s) => s.servers);
  const { addServer, addServers, removeServer, setEnabled, setToolEnabled, setToken: saveToken, setGitHubReuse, refreshServer, refreshAll, startSignIn } = useMcpStore.getState();
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [jsonOpen, setJsonOpen] = useState(false);
  const [jsonText, setJsonText] = useState('');
  const screenGuard = useScreenGuard('McpServers');

  const handleAdd = async () => {
    setError(null); setNote(null);
    if (!name.trim() || !url.trim()) { setError('Give the server a name and an address.'); return; }
    setAdding(true);
    const addedName = uniqueName(name.trim(), useMcpStore.getState().servers.map((s) => s.name));
    try {
      const id = await addServer({ name: addedName, url, token });
      const added = useMcpStore.getState().servers.find((server) => server.id === id);
      const need = added ? mcpServerCredentialNeed(added) : { needed: false, note: '' };
      if (added && need.needed) {
        await setEnabled(id, false);
        setNote(`Added ${addedName}. ${need.note}`);
      } else {
        setNote(`Added ${addedName}.`);
      }
      setName(''); setUrl(''); setToken('');
    } catch (e) { setError(String((e as Error)?.message || e)); } finally { setAdding(false); }
  };

  const handleImport = async () => {
    setError(null); setNote(null);
    try {
      const local = desktopStdioAvailable();
      const parsed = parseMcpConfig(jsonText, { allowLocal: local });
      setAdding(true);
      const ids = await addServers(parsed.servers);
      const added = useMcpStore.getState().servers.filter((server) => ids.includes(server.id));
      const needing = added.filter((server) => mcpServerCredentialNeed(server).needed);
      for (const server of needing) await setEnabled(server.id, false);
      setJsonText('');
      const skippedNote = parsed.skipped.length
        ? ` Skipped ${parsed.skipped.length} without a usable web address or command (${parsed.skipped.slice(0, 3).join(', ')}).${local ? '' : ' Local command servers need the Windows app.'}`
        : '';
      const waitingNote = needing.length ? ` ${needing.length} server${needing.length === 1 ? ' needs' : 's need'} a sign-in or token before they can be turned on.` : '';
      setNote(`Added ${ids.length} server${ids.length === 1 ? '' : 's'}.${waitingNote}${skippedNote}`);
    } catch (e) { setError(String((e as Error)?.message || e)); } finally { setAdding(false); }
  };

  const confirmRemove = (server: McpServer) => Alert.alert(`Remove ${server.name}?`, 'Its tools are no longer offered in chats.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: () => removeServer(server.id) },
  ]);

  const refreshOne = async (id: string) => { setBusyId(id); await refreshServer(id); setBusyId(null); };
  const refreshEvery = async () => { setRefreshingAll(true); try { await refreshAll(); } finally { setRefreshingAll(false); } };
  const changeToken = async (server: McpServer, next: string) => {
    setError(null); setNote(null); setBusyId(server.id);
    try {
      await saveToken(server.id, next);
      if (!next.trim() && !server.oauth) {
        await setEnabled(server.id, false);
        setNote(`${server.name} needs a token before it can be turned on again.`);
      } else {
        setNote(next.trim() ? `Token saved for ${server.name}.` : `Token removed for ${server.name}.`);
      }
    } catch (e) { setError(String((e as Error)?.message || e)); } finally { setBusyId(null); }
  };
  const toggleGitHubReuse = async (server: McpServer, allowed: boolean) => {
    setError(null); setNote(null);
    if (allowed) {
      const savedToken = await loadGitHubToken().catch(() => null);
      if (!savedToken) {
        setError('No GitHub token is saved. Create a token and save it on the GitHub screen first.');
        return;
      }
    }
    setBusyId(server.id);
    try { await setGitHubReuse(server.id, allowed); } catch (e) { setError(String((e as Error)?.message || e)); } finally { setBusyId(null); }
  };
  const beginSignIn = async (server: McpServer) => {
    setError(null); setNote(null); setBusyId(server.id);
    try {
      await startSignIn(server.id);
      setNote(`Opened your browser to sign in to ${server.name}. After you allow access, it returns here and checks the server.`);
    } catch (e) { setError(String((e as Error)?.message || e)); } finally { setBusyId(null); }
  };

  const addGate = useActionGate({ screen: 'McpServers', action: 'add-remote-server', onPress: handleAdd, disabled: adding });
  const jsonImportDisabled = adding || !jsonText.trim();
  const importGate = useActionGate({
    screen: 'McpServers', action: 'add-remote-server', onPress: handleImport, disabled: jsonImportDisabled,
  });
  if (screenGuard.checked && !screenGuard.allowed) {
    return (
      <SafeAreaView style={styles.container} edges={embedded ? [] : ['top', 'bottom']} testID="mcp-servers-screen">
        <View style={styles.content} testID="mcp-servers-blocked">
          <ActionGateNotice message={screenGuard.notice || screenGuard.reason} testID="mcp-servers-blocked-notice" />
        </View>
      </SafeAreaView>
    );
  }
  return (
    <SafeAreaView style={styles.container} edges={embedded ? [] : ['top', 'bottom']}>
      {!embedded && (
        <View style={styles.header}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => navigation.goBack()} style={styles.backButton}>
            <Icon name="arrow-left" size={20} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitle} numberOfLines={1} accessibilityRole="header">MCP tool servers</Text>
          <TouchableOpacity accessibilityLabel="Check every server again" accessibilityRole="button" accessibilityState={{ busy: refreshingAll, disabled: refreshingAll }} disabled={refreshingAll} onPress={() => { void refreshEvery(); }} style={[styles.backButton, refreshingAll && styles.buttonDisabled]} testID="mcp-refresh-all">
            {refreshingAll ? <ActivityIndicator size="small" color={colors.text} /> : <Icon name="refresh-cw" size={18} color={colors.text} />}
          </TouchableOpacity>
          <ConnectButton />
        </View>
      )}
      <ScrollView contentContainerStyle={[styles.content, wide.column]} keyboardShouldPersistTaps="handled">
        <Text style={[styles.note, { color: colors.textSecondary }]}>
          MCP lets Atlantis use tools, resources and ready-made prompts from other apps and servers: calendars, notes, databases, home devices and more. The server lists its tools, resources and prompts here, the chat can use one when your message needs it, and Atlantis asks for your yes before any call. Inputs you send go to that server, so only connect servers you trust. Private chats never use MCP tools. For a web server, press Sign in to use browser sign-in (OAuth) when the server offers it, or paste an access token. JSON import also keeps custom headers.{LOCAL_NOTE}
        </Text>

        <View style={styles.card}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Add a tool server</Text>
          <TextInput value={name} onChangeText={setName} placeholder="Name, e.g. Home notes" placeholderTextColor={colors.textMuted} accessibilityLabel="Server name" style={[styles.input, { color: colors.text, borderColor: colors.border }]} testID="mcp-add-name" />
          <TextInput value={url} onChangeText={setUrl} placeholder="Address, https://example.com/mcp" placeholderTextColor={colors.textMuted} autoCapitalize="none" autoCorrect={false} keyboardType="url" accessibilityLabel="Server address" style={[styles.input, { color: colors.text, borderColor: colors.border }]} testID="mcp-add-url" />
          <TextInput value={token} onChangeText={setToken} placeholder="Access token (if the server needs one)" placeholderTextColor={colors.textMuted} autoCapitalize="none" autoCorrect={false} secureTextEntry accessibilityLabel="Access token" style={[styles.input, { color: colors.text, borderColor: colors.border }]} testID="mcp-add-token" />
          <View style={styles.actions}>
            <TouchableOpacity style={[styles.primaryButton, adding && styles.buttonDisabled]} disabled={adding} onPress={addGate.onPress} testID="mcp-add-button" accessibilityRole="button" accessibilityLabel="Add and check server" accessibilityState={{ disabled: adding, busy: adding }}>
              {adding ? <ActivityIndicator size="small" color={colors.background} /> : <Text style={[styles.primaryButtonText, { color: colors.background }]}>Add and check</Text>}
            </TouchableOpacity>
            <TouchableOpacity style={styles.linkButton} onPress={() => setJsonOpen((v) => !v)} testID="mcp-json-toggle" accessibilityRole="button" accessibilityLabel={jsonOpen ? 'Hide JSON import' : 'Import from a JSON config'} accessibilityState={{ expanded: jsonOpen }}>
              <Text style={[styles.linkButtonText, { color: colors.primary }]}>{jsonOpen ? 'Hide JSON import' : 'Import from a JSON config'}</Text>
            </TouchableOpacity>
          </View>
          <ActionGateNotice message={addGate.notice} testID="mcp-add-gate" />
        </View>

        {jsonOpen && (
          <View style={styles.card} testID="mcp-json-card">
            <Text style={[styles.cardTitle, { color: colors.text }]}>Import servers from JSON</Text>
            <Text style={[styles.note, { color: colors.textSecondary }]}>Paste the mcpServers part of a Claude or OpenClaw config. Web (url) servers are added, and their custom headers are kept.{JSON_LOCAL_NOTE}</Text>
            <TextInput value={jsonText} onChangeText={setJsonText} multiline placeholder={'{"mcpServers":{"my-server":{"url":"https://example.com/mcp"}}}'} placeholderTextColor={colors.textMuted} autoCapitalize="none" autoCorrect={false} accessibilityLabel="MCP server config JSON" style={[styles.input, styles.jsonInput, { color: colors.text, borderColor: colors.border }]} testID="mcp-json-input" />
            <TouchableOpacity style={[styles.primaryButton, jsonImportDisabled && styles.buttonDisabled]} disabled={jsonImportDisabled} onPress={importGate.onPress} testID="mcp-json-import" accessibilityRole="button" accessibilityLabel="Import servers from JSON" accessibilityState={{ disabled: jsonImportDisabled, busy: adding }}>
              <Text style={[styles.primaryButtonText, { color: colors.background }]}>Import servers</Text>
            </TouchableOpacity>
            <ActionGateNotice message={importGate.notice} testID="mcp-json-gate" />
          </View>
        )}

        <AccountingAppsCard />
        <McpCatalogCard servers={servers} onNote={setNote} onError={setError} />

        {!!error && <ErrorState message={error} testID="mcp-error" />}
        {!!note && <Text style={[styles.note, { color: colors.primary }]} testID="mcp-note">{note}</Text>}

        {servers.length === 0
          ? <EmptyState icon="server" title="No tool servers added" body="Add one above to give the AI more tools." testID="mcp-empty" />
          : servers.map((server) => (
            <ServerCard
              key={server.id} server={server} colors={colors} busy={busyId === server.id}
              onToggle={(on) => {
                const need = mcpServerCredentialNeed(server);
                if (on && need.needed) { setNote(need.note); return; }
                setBusyId(server.id); void setEnabled(server.id, on).finally(() => setBusyId(null));
              }}
              onRefresh={() => { void refreshOne(server.id); }}
              onRemove={() => confirmRemove(server)}
              onSignIn={() => { void beginSignIn(server); }}
              onTokenChange={(next) => { void changeToken(server, next); }}
              onToolToggle={(toolName, on) => setToolEnabled(server.id, toolName, on)}
              onGitHubReuse={(on) => { void toggleGitHubReuse(server, on); }}
            />
          ))}
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors, shadows: ThemeShadows) => ({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const,
    paddingHorizontal: SPACING.lg, paddingVertical: SPACING.md, minHeight: 60,
    borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface, ...shadows.small, zIndex: 1,
  },
  backButton: { width: SIZES.touchTarget, height: SIZES.touchTarget, alignItems: 'center' as const, justifyContent: 'center' as const },
  headerTitle: { ...TYPOGRAPHY.h2, color: colors.text, flex: 1, textAlign: 'center' as const },
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 60 },
  card: { borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: SPACING.md, gap: SPACING.sm, backgroundColor: colors.surface },
  cardTitle: { ...TYPOGRAPHY.h3 },
  tokenBox: { gap: SPACING.xs, paddingTop: SPACING.xs, borderTopWidth: 1, borderTopColor: colors.border },
  credentialBox: { gap: SPACING.xs, paddingTop: SPACING.xs, borderTopWidth: 1, borderTopColor: colors.border },
  keyLink: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 5, minHeight: SIZES.touchTarget },
  note: { ...TYPOGRAPHY.bodySmall },
  input: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, fontSize: FONT_SIZE.body, minHeight: SIZES.touchTarget },
  jsonInput: { minHeight: 110, textAlignVertical: 'top' as const, fontSize: FONT_SIZE.compact },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm },
  grow: { flex: 1 },
  actions: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.md, flexWrap: 'wrap' as const },
  primaryButton: { backgroundColor: colors.primary, borderRadius: 10, minHeight: SIZES.touchTarget, paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm + 2, alignItems: 'center' as const, justifyContent: 'center' as const },
  buttonDisabled: { opacity: 0.5 },
  primaryButtonText: { ...TYPOGRAPHY.body, fontWeight: '400' as const },
  linkButton: { minHeight: SIZES.touchTarget, justifyContent: 'center' as const, paddingVertical: SPACING.sm },
  linkButtonText: { ...TYPOGRAPHY.bodySmall },
  smallButton: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 5, minHeight: SIZES.touchTarget, paddingRight: SPACING.sm },
  smallButtonText: { ...TYPOGRAPHY.bodySmall },
});

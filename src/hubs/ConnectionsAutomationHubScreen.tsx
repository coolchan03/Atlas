// Re-export the Phase 2 minimum fixture matrix with the Connections hub entry.
export { MINIMUM_FIXTURES, fixtureById } from '../phase2/fixtureMatrix';
export type { MinimumFixture } from '../phase2/fixtureMatrix';

/**
 * Connections & Automation hub: MCP tool servers, APIs and hooks in one screen, plus an overview grouped by cost and
 * login (free/no key, needs a key, OAuth sign-in, local). Every card points at the existing screen that holds the real
 * setup and test controls; no configuration is copied or stored here.
 */
import React, { useMemo, useState } from 'react';
import { Clipboard, Linking, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { HubScreen, type HubTab } from '../hub/HubScreen';
import { Button } from '../components/Button';
import { DestinationList, type Destination } from '../shell/DestinationList';
import { go } from '../shell/destinations';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { McpServersScreen } from '../screens/McpServersScreen';
import { HooksScreen } from '../settings/HooksScreen';
import { connectionsByCategory } from './connectionCatalog';
import { buildConnectionsManager, entryRunsOn, searchConnectionActions, type ConnectionStatus } from './connectionsManager';
import { useMcpStore } from '../stores/mcpStore';
import { useHookStore } from '../extensions/hookStore';
import { currentTarget, isScreenShown } from '../platform/featureSupport';
import { duplicateActions, exportConnectorConfig, suggestMissingConnector } from '../integrations/maintenance';
import { API_TEMPLATES } from '../integrations/apiConnectors';

const STATUS_LABELS: Array<{ id: 'all' | ConnectionStatus; label: string }> = [
  { id: 'all', label: 'All' }, { id: 'installed', label: 'Installed' },
  { id: 'available', label: 'Available' }, { id: 'needs-setup', label: 'Needs setup' },
];

const ConnectionOverview: React.FC = () => {
  const { colors } = useTheme();
  const servers = useMcpStore((s) => s.servers);
  const hooks = useHookStore((s) => s.hooks);
  const platform = currentTarget();
  const manager = useMemo(() => buildConnectionsManager({ mcpServers: servers, hooks, platform }), [servers, hooks, platform]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | ConnectionStatus>('all');
  const [copiedSafe, setCopiedSafe] = useState(false);
  const searching = query.trim().length > 0;
  const statusView = filter !== 'all' || searching;
  const matchingActions = useMemo(
    () => (searching ? searchConnectionActions(manager, query).slice(0, 12) : []),
    [manager, query, searching],
  );
  const duplicateGroups = useMemo(() => duplicateActions(manager.actions.map((action) => {
    const definition = (action.definition ?? {}) as { method?: unknown; path?: unknown; name?: unknown };
    return {
      id: action.id,
      name: typeof definition.name === 'string' ? definition.name : action.label,
      method: typeof definition.method === 'string' ? definition.method : action.source === 'mcp' ? 'MCP' : action.source.toUpperCase(),
      path: typeof definition.path === 'string' ? definition.path : action.label,
    };
  })), [manager]);
  const missingConnector = useMemo(
    () => (searching ? suggestMissingConnector(query, manager.sections.installed.map((item) => item.title)) : null),
    [manager, query, searching],
  );
  const safeConnectorConfig = useMemo(() => exportConnectorConfig([
    ...servers.map((server) => {
      const raw = server as any;
      const needsSecret = !!(raw.token || raw.credentialRef);
      return {
        id: `mcp:${server.id}`, name: server.name, baseUrl: raw.url || 'local://mcp',
        ...(needsSecret ? { secretRef: { ref: `mcp:${server.id}:credential`, name: 'MCP credential' } } : {}),
        actions: (server.tools ?? []).filter((tool) => !(server.disabledTools ?? []).includes(tool.name))
          .map((tool) => ({ id: tool.name, name: tool.name, method: 'MCP', path: tool.name })),
      };
    }),
    ...API_TEMPLATES.map((template) => ({
      id: `api:${template.id}`, name: template.name, baseUrl: template.baseUrl,
      ...(template.secretName ? { secretRef: { ref: template.secretName, name: template.secretName } } : {}),
      actions: template.actions.map((action) => ({ id: action.id, name: action.name, method: action.method, path: action.path })),
    })),
  ]), [servers]);
  const shownStatuses: ConnectionStatus[] = filter === 'all' ? ['installed', 'available', 'needs-setup'] : [filter];
  const openEntry = (id: string) => {
    const entry = connectionsByCategory().flatMap((group) => group.entries).find((item) => item.id === id);
    if (entry) go(entry.screen, entry.params);
  };
  return (
    <ScrollView contentContainerStyle={styles.content} testID="connections-overview" keyboardShouldPersistTaps="handled">
      <Text style={[styles.intro, { color: colors.textSecondary }]}>
        Connect tools, model providers and automation. Passwords, API keys and tokens stay in the device secure store;
        they are never put in chat text or backups. Each card opens the screen with the real setup and test controls.
      </Text>
      <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="connector-maintenance">
        <Text style={[styles.title, { color: colors.text }]}>Check before you connect</Text>
        {duplicateGroups.length > 0 ? (
          <Text style={[styles.note, { color: colors.error }]} testID="connector-duplicates">
            Duplicate actions: {duplicateGroups.map((group) => `${group.kept} also lists ${group.duplicates.join(', ')} (${group.reason})`).join('; ')}
          </Text>
        ) : (
          <Text style={[styles.note, { color: colors.textSecondary }]} testID="connector-no-duplicates">No duplicate actions found.</Text>
        )}
        <Button title="Copy safe connector settings" variant="outline" size="small" testID="connector-export-safe"
          onPress={() => { Clipboard.setString(safeConnectorConfig); setCopiedSafe(true); }} />
        {copiedSafe && <Text style={[styles.note, { color: colors.textSecondary }]} testID="connector-export-done">Safe settings copied. Secret values and headers are not included.</Text>}
      </View>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search actions, tools and providers"
        placeholderTextColor={colors.textMuted}
        accessibilityLabel="Search connections and actions"
        testID="connections-search"
        style={[styles.search, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
      />
      <View style={styles.filters}>
        {STATUS_LABELS.map((item) => (
          <TouchableOpacity
            key={item.id}
            onPress={() => setFilter(item.id)}
            accessibilityRole="button"
            accessibilityState={{ selected: filter === item.id }}
            testID={`connections-filter-${item.id}`}
            style={[styles.filterChip, { borderColor: filter === item.id ? colors.primary : colors.border }]} accessibilityLabel={`${item.label} filter`}>
            <Text style={[styles.note, { color: filter === item.id ? colors.primary : colors.textSecondary }]}>
              {item.label} ({item.id === 'all' ? manager.actions.length : manager.sections[item.id].length})
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      {statusView && shownStatuses.map((status) => (
        <View key={status} testID={`connections-section-${status}`} style={styles.group}>
          <Text style={[styles.heading, { color: colors.text }]} accessibilityRole="header">
            {STATUS_LABELS.find((item) => item.id === status)?.label}
          </Text>
          {manager.sections[status].map((item) => (
            <View key={item.id} testID={`connection-manager-${item.id}`} style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
              <Text style={[styles.title, { color: colors.text }]}>{item.title}</Text>
              <Text style={[styles.note, { color: colors.textSecondary }]}>{item.reason}</Text>
              <Text style={[styles.note, { color: colors.text }]} testID={`connection-data-${item.id}`}>
                {item.dataLeavesDevice ? 'Sends data off this device.' : 'Stays on this device.'} Agents: {item.agents.join(', ')}.
              </Text>
              <Button title="Open setup" variant="outline" size="small" onPress={() => openEntry(item.id)} testID={`connection-manager-open-${item.id}`} numberOfLines={2} />
            </View>
          ))}
        </View>
      ))}
      {searching && (
        <View style={styles.group} testID="connections-action-results">
          <Text style={[styles.heading, { color: colors.text }]} accessibilityRole="header">Matching actions</Text>
          {matchingActions.length === 0 ? (
            <Text style={[styles.note, { color: colors.textSecondary }]} testID={missingConnector ? 'connections-missing-connector' : 'connections-no-actions'}>
              {missingConnector
                ? `No matching action. ${missingConnector} is not connected yet. Open its setup to add it.`
                : 'No matching action. Try another word, or clear the search to browse every connection.'}
            </Text>
          ) : matchingActions.map((action) => (
            <View key={action.id} testID={`connection-action-${action.id}`} style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
              <Text style={[styles.title, { color: colors.text }]}>{action.label}</Text>
              <Text style={[styles.note, { color: colors.textSecondary }]}>{action.ownerTitle}: {action.description}</Text>
              <Text style={[styles.note, { color: colors.text }]}>
                {action.dataLeavesDevice ? 'Sends data off this device.' : 'Stays on this device.'}
              </Text>
            </View>
          ))}
        </View>
      )}
      {!statusView && connectionsByCategory().map(({ category, entries }) => ({ category, entries: entries.filter((e) => entryRunsOn(e, platform)) })).filter((group) => group.entries.length).map(({ category, entries }) => (
        <View key={category.id} testID={`connection-category-${category.id}`} style={styles.group}>
          <Text style={[styles.heading, { color: colors.text }]} accessibilityRole="header">{category.label}</Text>
          <Text style={[styles.note, { color: colors.textSecondary }]}>{category.description}</Text>
          {entries.map((entry) => (
            <View key={entry.id} testID={`connection-${entry.id}`} style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
              <Text style={[styles.title, { color: colors.text }]}>{entry.title}</Text>
              <Text style={[styles.note, { color: colors.textSecondary }]}>{entry.description}</Text>
              <Text style={[styles.note, { color: colors.text }]} testID={`connection-cost-${entry.id}`}>{entry.costNote}</Text>
              <Text style={[styles.note, { color: colors.textSecondary }]} testID={`connection-test-${entry.id}`}>{entry.testNote}</Text>
              {entry.getKeyLinks?.length ? (
                <View style={styles.keyLinks} testID={`connection-key-links-${entry.id}`}>
                  <Text style={[styles.note, { color: colors.textSecondary }]}>Get the key or token:</Text>
                  {entry.getKeyLinks.map((link, index) => (
                    <TouchableOpacity
                      key={link.url}
                      style={styles.keyLink}
                      onPress={() => { Linking.openURL(link.url).catch(() => undefined); }}
                      accessibilityRole="link"
                      testID={`connection-key-${entry.id}-${index}`} accessibilityLabel={`Get key or token: ${link.label}`}>
                      <Icon name="external-link" size={15} color={colors.primary} />
                      <Text style={[styles.note, { color: colors.primary }]}>{link.label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}
              <Button title="Open setup and test" variant="outline" size="small" onPress={() => go(entry.screen, entry.params)}
                testID={`connection-open-${entry.id}`} numberOfLines={2} />
            </View>
          ))}
        </View>
      ))}
    </ScrollView>
  );
};

/** Existing API and model-provider screens, with the honest note that keys may cost money. */
export const connectionApiLinks = (): Destination[] => [
  { id: 'api-remote-servers', title: 'Remote servers and API keys', description: 'Add a local or remote model server, test it and set its keys', icon: 'server', onPress: () => go('RemoteServers') },
  { id: 'api-failover', title: 'Failover and API key pools', description: 'Backup servers and key rotation in Models > Backups (not a file backup)', icon: 'repeat', onPress: () => go('ModelHub', { tab: 'backup' }) },
  // These two need the Windows app, so other builds do not list them.
  ...(isScreenShown('LocalApi') ? [{ id: 'api-local-api', title: 'Local API', description: 'Let other programs on this Windows PC use the active model', icon: 'terminal', onPress: () => go('LocalApi') }] : []),
  ...(isScreenShown('SshHosts') ? [{ id: 'api-ssh-hosts', title: 'SSH hosts', description: 'Saved remote computers for SSH commands and file transfer', icon: 'hard-drive', onPress: () => go('SshHosts') }] : []),
  { id: 'api-sandbox', title: 'Code sandbox backend', description: 'Built-in sandbox, Docker on Windows or a saved SSH host', icon: 'box', onPress: () => go('SandboxBackend') },
];

const ApiPanel: React.FC = () => {
  const { colors } = useTheme();
  return (
    <ScrollView contentContainerStyle={styles.content} testID="connections-apis" keyboardShouldPersistTaps="handled">
      <Text style={[styles.intro, { color: colors.textSecondary }]}>
        API keys for remote model providers are kept in the device secure store. Providers may charge for use. Remote
        servers that run on your own network need no key.
      </Text>
      <DestinationList heading="APIs and providers" items={connectionApiLinks()} />
    </ScrollView>
  );
};

/** Tabs of the Connections & Automation hub. Exported so tests and the hub agree on the tab order. */
export const connectionsAutomationTabs = (): HubTab[] => [
  { id: 'overview', label: 'Overview', icon: 'grid', render: () => <ConnectionOverview /> },
  { id: 'mcp', label: 'MCP servers', icon: 'plug', render: () => <McpServersScreen embedded /> },
  { id: 'apis', label: 'APIs', icon: 'key', render: () => <ApiPanel /> },
  // Hooks run commands: the tab exists only where that can happen.
  ...(isScreenShown('Hooks') ? [{ id: 'hooks', label: 'Hooks', icon: 'anchor', render: () => <HooksScreen embedded /> }] : []),
];

export const ConnectionsAutomationHubScreen: React.FC = () => (
  <HubScreen title="Connections & Automation" testID="connections-automation-hub" tabs={connectionsAutomationTabs()} />
);

const styles = StyleSheet.create({
  content: { width: '100%' as const, maxWidth: 1100, alignSelf: 'center' as const, padding: SPACING.lg, paddingBottom: SPACING.xxl },
  search: { borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.md, minHeight: SIZES.touchTarget },
  filters: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs, marginTop: SPACING.sm, marginBottom: SPACING.sm },
  filterChip: { borderWidth: 1, borderRadius: 16, paddingHorizontal: SPACING.sm, minHeight: 44, justifyContent: 'center' as const },
  intro: { ...TYPOGRAPHY.bodySmall, marginBottom: SPACING.md },
  group: { marginBottom: SPACING.lg, gap: SPACING.xs },
  heading: { ...TYPOGRAPHY.h3 },
  note: { ...TYPOGRAPHY.bodySmall },
  card: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, gap: SPACING.xs, marginTop: SPACING.xs },
  title: { ...TYPOGRAPHY.body },
  keyLinks: { gap: SPACING.xs, marginTop: SPACING.xs },
  keyLink: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs, minHeight: SIZES.touchTarget },
});

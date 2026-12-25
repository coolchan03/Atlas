import React, { useState } from 'react';
import { ActivityIndicator, Switch, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { useMcpStore, type McpServer } from '../stores/mcpStore';
import { MCP_CATALOG_GROUPS, serverForEntry, type McpCatalogEntry } from './catalog';
import { credentialDescription, visibleDirectoryGroups } from '../integrations/directory';
import { currentTarget } from '../platform/featureSupport';

interface Props {
  servers: McpServer[];
  onNote: (text: string) => void;
  onError: (text: string) => void;
}

/** A card of well-known servers, each with a switch. Turning one on adds it and checks it; turning it off disables it. */
export const McpCatalogCard: React.FC<Props> = ({ servers, onNote, onError }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [open, setOpen] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const groups = visibleDirectoryGroups(MCP_CATALOG_GROUPS, currentTarget());

  const toggle = async (entry: McpCatalogEntry, on: boolean) => {
    if (busyId) return;
    onError(''); onNote('');
    setBusyId(entry.id);
    try {
      const existing = serverForEntry(servers, entry);
      if (existing) {
        await useMcpStore.getState().setEnabled(existing.id, on);
        onNote(on ? `Turned on ${entry.name}.` : `Turned off ${entry.name}.`);
        return;
      }
      if (!on) return;
      const id = await useMcpStore.getState().addServer({
        name: entry.name, url: entry.url,
        credentialRef: entry.credential === 'github-token' ? 'github-token' : undefined,
      });
      const added = useMcpStore.getState().servers.find((server) => server.id === id);
      onNote(added?.status === 'error'
        ? entry.credential === 'github-token'
          ? `Added ${entry.name}. Sign in, or turn on saved GitHub token reuse on its card.`
          : `Added ${entry.name}. ${added.error || 'It could not connect yet.'} Press Sign in or Change token on its card.`
        : `Turned on ${entry.name}.`);
    } catch (e) {
      onError(String((e as Error)?.message || e));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <View style={styles.card} testID="mcp-catalog">
      <View style={styles.headRow}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Well-known servers</Text>
        <TouchableOpacity style={styles.linkButton} onPress={() => setOpen((v) => !v)} testID="mcp-catalog-toggle" accessibilityRole="button" accessibilityLabel={open ? 'Hide well-known servers' : 'Show well-known servers'}>
          <Icon name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.primary} />
          <Text style={[styles.linkText, { color: colors.primary }]}>{open ? 'Hide' : 'Show'}</Text>
        </TouchableOpacity>
      </View>
      {open && (
        <>
          <Text style={[styles.note, { color: colors.textSecondary }]}>Turn on a server to add it and check its tools. Servers that need an account show Sign in on their card after you turn them on. Every call still asks you first. Unsupported or unavailable listings are hidden on this build.</Text>
          {groups.map((group) => (
            <View key={group.id} style={styles.group}>
              <Text style={[styles.groupLabel, { color: colors.textMuted }]}>{group.label}</Text>
              {group.entries.map((entry) => {
                const existing = serverForEntry(servers, entry);
                const on = !!existing?.enabled;
                const busy = busyId === entry.id;
                return (
                  <View key={entry.id} style={styles.row} testID={`mcp-catalog-${entry.id}`}>
                    <View style={styles.grow}>
                      <Text style={[styles.rowTitle, { color: colors.text }]}>{entry.name}</Text>
                      <Text style={[styles.note, { color: colors.textSecondary }]}>{entry.description}</Text>
                      <Text style={[styles.note, { color: colors.textMuted }]} testID={`mcp-catalog-labels-${entry.id}`}>{entry.authLabels.join(' · ')}</Text>
                      <Text style={[styles.note, { color: colors.textMuted }]}>{entry.authNote}</Text>
                      <Text style={[styles.note, { color: colors.textMuted }]} testID={`mcp-catalog-details-${entry.id}`}>
                        {`Terms: ${entry.terms.replace(/^https?:\/\//, '')} · Limits: ${entry.quota} · Speed: ${entry.latency} · Data sent: ${entry.dataSensitivity}`}
                      </Text>
                      <Text style={[styles.note, { color: colors.textMuted }]} testID={`mcp-catalog-credential-${entry.id}`}>
                        {entry.credentialNote ?? credentialDescription(entry)} · Works on: {entry.platforms.join(', ')}
                      </Text>
                    </View>
                    {busy
                      ? <ActivityIndicator size="small" color={colors.primary} />
                      : (
                        <Switch
                          value={on}
                          onValueChange={(next) => { void toggle(entry, next); }}
                          testID={`mcp-catalog-switch-${entry.id}`}
                          accessibilityLabel={`${on ? 'Turn off' : 'Turn on'} ${entry.name}`}
                          trackColor={{ false: colors.border, true: `${colors.primary}80` }}
                          thumbColor={on ? colors.primary : colors.textMuted}
                        />
                      )}
                  </View>
                );
              })}
            </View>
          ))}
        </>
      )}
    </View>
  );
};

const createStyles = (colors: ThemeColors, shadows: ThemeShadows) => ({
  card: { borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: SPACING.md, gap: SPACING.sm, backgroundColor: colors.surface, ...shadows.small },
  headRow: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const },
  cardTitle: { ...TYPOGRAPHY.h3 },
  note: { ...TYPOGRAPHY.bodySmall },
  linkButton: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 4, paddingVertical: SPACING.xs },
  linkText: { ...TYPOGRAPHY.bodySmall },
  group: { gap: SPACING.xs, paddingTop: SPACING.xs },
  groupLabel: { ...TYPOGRAPHY.meta },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm, paddingVertical: SPACING.xs },
  grow: { flex: 1 },
  rowTitle: { ...TYPOGRAPHY.body },
});

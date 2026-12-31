import React, { useState } from 'react';
import { ActivityIndicator, Switch, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { useMcpStore, type McpServer } from '../stores/mcpStore';
import { MCP_CATALOG_GROUPS, serverForEntry, type McpCatalogEntry } from './catalog';
import { credentialDescription, visibleDirectoryGroups } from '../integrations/directory';
import { mcpServerCredentialNeed, type McpCredentialNeed } from '../services/mcp/credentialGate';
import { currentTarget } from '../platform/featureSupport';
import { TARGET_NAMES } from '../platform/elsewhere';
import { ExternalLinkFeedback, useExternalLink } from '../components/ExternalLinkFeedback';

interface Props {
  servers: McpServer[];
  onNote: (text: string) => void;
  onError: (text: string) => void;
}

/** The credential gate for an entry before it is added: a sign-in server has no credential yet. */
function gateForEntry(entry: McpCatalogEntry, existing?: McpServer): McpCredentialNeed {
  if (existing) return mcpServerCredentialNeed(existing);
  return mcpServerCredentialNeed({ url: entry.url, credentialRef: entry.credential === 'github-token' ? 'github-token' : undefined });
}

/** A card of well-known servers. Servers without an account can be turned on in one step; servers that need a sign-in or key are added switched off until the credential exists. */
export const McpCatalogCard: React.FC<Props> = ({ servers, onNote, onError }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [open, setOpen] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const keyLink = useExternalLink();
  const groups = visibleDirectoryGroups(MCP_CATALOG_GROUPS, currentTarget());

  const toggle = async (entry: McpCatalogEntry, on: boolean) => {
    if (busyId) return;
    onError(''); onNote('');
    const existing = serverForEntry(useMcpStore.getState().servers, entry);
    const need = gateForEntry(entry, existing);
    if (on && need.needed) {
      onNote(`${entry.name} stays off. ${need.note}`);
      return;
    }
    setBusyId(entry.id);
    try {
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

  /** Adds a sign-in server switched off, so the person can sign in or paste a token on its card. */
  const addOff = async (entry: McpCatalogEntry) => {
    if (busyId) return;
    onError(''); onNote('');
    setBusyId(entry.id);
    try {
      const id = await useMcpStore.getState().addServer({
        name: entry.name, url: entry.url,
        credentialRef: entry.credential === 'github-token' ? 'github-token' : undefined,
      });
      await useMcpStore.getState().setEnabled(id, false);
      const need = gateForEntry(entry);
      onNote(`Added ${entry.name} switched off. ${need.note || 'Sign in or add its key on its card before turning it on.'}`);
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
          <Text style={[styles.note, { color: colors.textSecondary }]}>Turn on a server without an account to add it and check its tools. Servers that need a sign-in or key are added switched off; sign in or add the key on their card before turning them on. Every call still asks you first. Unsupported or unavailable listings are hidden on this build.</Text>
          {groups.map((group) => (
            <View key={group.id} style={styles.group}>
              <Text style={[styles.groupLabel, { color: colors.textMuted }]}>{group.label}</Text>
              {group.entries.map((entry) => {
                const existing = serverForEntry(servers, entry);
                const on = !!existing?.enabled;
                const busy = busyId === entry.id;
                const need = gateForEntry(entry, existing);
                const blockedOn = need.needed && !on;
                return (
                  <View key={entry.id} style={styles.row} testID={`mcp-catalog-${entry.id}`}>
                    <View style={styles.grow}>
                      <Text style={[styles.rowTitle, { color: colors.text }]}>{entry.name}</Text>
                      <Text style={[styles.note, { color: colors.textSecondary }]}>{entry.description}</Text>
                      <Text style={[styles.note, { color: colors.textMuted }]} testID={`mcp-catalog-labels-${entry.id}`}>{entry.authLabels.join(' · ')}</Text>
                      {entry.authNote.replace(/\.$/, '') !== entry.authLabels.join(' · ') && <Text style={[styles.note, { color: colors.textMuted }]}>{entry.authNote}</Text>}
                      <Text style={[styles.note, { color: colors.textMuted }]} testID={`mcp-catalog-details-${entry.id}`}>
                        {`Terms: ${entry.terms.replace(/^https?:\/\//, '')} · Limits: ${entry.quota} · Speed: ${entry.latency} · Data sent: ${entry.dataSensitivity}`}
                      </Text>
                      <Text style={[styles.note, { color: colors.textMuted }]} testID={`mcp-catalog-credential-${entry.id}`}>
                        {entry.credentialNote ?? credentialDescription(entry)} · Works on: {entry.platforms.map((p) => TARGET_NAMES[p]).join(', ')}
                      </Text>
                      {need.needed && (
                        <View style={styles.keyBox} testID={`mcp-catalog-key-needed-${entry.id}`}>
                          <Text style={[styles.note, { color: colors.error }]}>{need.note}</Text>
                          {need.getKeyUrl && need.getKeyLabel ? (
                            <TouchableOpacity
                              onPress={() => { void keyLink.open(need.getKeyUrl); }}
                              style={styles.keyLink}
                              accessibilityRole="link"
                              accessibilityLabel={need.getKeyLabel}
                              testID={`mcp-catalog-key-link-${entry.id}`}
                            >
                              <Icon name="external-link" size={14} color={colors.primary} />
                              <Text style={[styles.note, { color: colors.primary }]}>{need.getKeyLabel}</Text>
                            </TouchableOpacity>
                          ) : null}
                          <ExternalLinkFeedback link={keyLink} url={need.getKeyUrl} testID={`mcp-catalog-key-link-${entry.id}`} />
                        </View>
                      )}
                    </View>
                    {busy
                      ? <ActivityIndicator size="small" color={colors.primary} />
                      : (
                        <View style={styles.controls}>
                          {blockedOn && !existing && (
                            <TouchableOpacity
                              onPress={() => { void addOff(entry); }}
                              style={[styles.addButton, { borderColor: colors.primary }]}
                              accessibilityRole="button"
                              accessibilityLabel={`Add ${entry.name} switched off`}
                              testID={`mcp-catalog-add-${entry.id}`}
                            >
                              <Text style={[styles.note, { color: colors.primary }]}>Add server</Text>
                            </TouchableOpacity>
                          )}
                          <Switch
                            value={on}
                            disabled={blockedOn}
                            onValueChange={(next) => { void toggle(entry, next); }}
                            testID={`mcp-catalog-switch-${entry.id}`}
                            accessibilityLabel={`${on ? 'Turn off' : 'Turn on'} ${entry.name}`}
                            accessibilityState={{ disabled: blockedOn, checked: on }}
                            trackColor={{ false: colors.border, true: `${colors.primary}80` }}
                            thumbColor={on ? colors.primary : colors.textMuted}
                          />
                        </View>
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
  cardTitle: { ...TYPOGRAPHY.h3, fontWeight: '400' as const },
  note: { ...TYPOGRAPHY.bodySmall },
  linkButton: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 4, paddingVertical: SPACING.xs, minHeight: SIZES.touchTarget },
  linkText: { ...TYPOGRAPHY.bodySmall },
  group: { gap: SPACING.xs, paddingTop: SPACING.xs },
  groupLabel: { ...TYPOGRAPHY.meta },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm, paddingVertical: SPACING.xs, minHeight: SIZES.touchTarget },
  grow: { flex: 1 },
  rowTitle: { ...TYPOGRAPHY.body, fontWeight: '400' as const },
  keyBox: { gap: SPACING.xs, paddingTop: SPACING.xs, borderTopWidth: 1, borderTopColor: colors.border, marginTop: SPACING.xs },
  keyLink: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs, minHeight: SIZES.touchTarget },
  controls: { alignItems: 'center' as const, gap: SPACING.xs },
  addButton: { borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.sm, minHeight: SIZES.touchTarget, justifyContent: 'center' as const },
});

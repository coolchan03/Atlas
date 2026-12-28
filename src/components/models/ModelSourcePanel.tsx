/**
 * MODEL-05 · One source block for a file: what it is (file, publisher, host, revision, size,
 * clickable source) and the four browser escape actions. Used on catalog details, the
 * active queue, dependency views and failure views.
 */
import React, { useState } from 'react';
import { ActivityIndicator, Clipboard, Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import {
  browserOpenPlan, copyLinkFor, openInBrowser, sourceFacts, viewPageUrl, type DownloadSourceInfo,
} from '../../models/browserDownload';
import { rememberPendingBrowserImport } from '../../models/pendingBrowserImports';
import { useBrowserImport, type PickedFile } from '../../models/useBrowserImport';

export interface ModelSourcePanelProps {
  source: DownloadSourceInfo;
  /** Extra files that can be picked together with the main file (for example the vision projector). */
  companions?: DownloadSourceInfo[];
  testID?: string;
  compact?: boolean;
  showImport?: boolean;
  /** When set, the validated file goes to this handler (attaching a companion) instead of importing a model. */
  attach?: (file: PickedFile) => Promise<string | void> | string | void;
  onImported?: (message: string) => void;
}

type Note = { text: string; tone: 'info' | 'error' | 'ok' } | null;

const SOURCE_LABEL: Record<string, string> = {
  main: 'Download options',
  shard: 'Part file',
  vision: 'Vision file',
  encoder: 'Text encoder',
  decoder: 'Image decoder',
  support: 'Support file',
};

export const ModelSourcePanel: React.FC<ModelSourcePanelProps> = ({
  source, companions, testID = 'model-source', compact = false, showImport = true, attach, onImported,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { importSource, busy, importing } = useBrowserImport();
  const [note, setNote] = useState<Note>(null);
  const [copied, setCopied] = useState(false);
  const facts = sourceFacts(source);
  const link = source.sourceUrl || source.pageUrl;
  const page = viewPageUrl(source);

  const open = async (url: string, okNote: string, gatedNote?: string) => {
    const result = await openInBrowser(url, (target) => Linking.openURL(target));
    if (!result.ok) { setNote({ text: result.message || 'Could not open the browser.', tone: 'error' }); return; }
    setNote({ text: gatedNote ? `${gatedNote} Opened in the browser.` : okNote, tone: 'info' });
  };

  const onOpenDownload = async () => {
    if (source.role === 'main') rememberPendingBrowserImport(source);
    const plan = browserOpenPlan(source);
    if (!plan.url) { setNote({ text: 'No public link is known for this file.', tone: 'error' }); return; }
    await open(plan.url, 'Opened in the browser. When the file is saved, come back and tap Import downloaded file.', plan.gated ? plan.note : undefined);
  };

  const onViewPage = async () => {
    if (!page) { setNote({ text: 'No publisher page is known for this file.', tone: 'error' }); return; }
    await open(page, 'Opened the publisher page in the browser.');
  };

  const onCopy = () => {
    const value = copyLinkFor(source);
    if (!value) { setNote({ text: 'No public link is known for this file.', tone: 'error' }); return; }
    Clipboard.setString(value);
    setCopied(true);
    setNote({ text: 'Public link copied.', tone: 'ok' });
  };

  const onImport = async () => {
    setNote(null);
    const outcome = await importSource({ source, companions, attach });
    if (outcome.status === 'cancelled') return;
    if (outcome.status === 'imported') {
      setNote({ text: outcome.message, tone: 'ok' });
      onImported?.(outcome.message);
      return;
    }
    setNote({ text: outcome.message, tone: 'error' });
  };

  const action = (item: { id: string; icon: string; text: string; onPress: () => void; disabled?: boolean }) => {
    const { id, icon, text, onPress, disabled = false } = item;
    return (
      <TouchableOpacity
        key={id}
        testID={`${testID}-${id}`}
        accessibilityRole="button"
        accessibilityLabel={text}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onPress}
        style={[styles.action, disabled && styles.actionDisabled, { borderColor: colors.border, backgroundColor: colors.surfaceLight }]}
      >
        <Icon name={icon} size={15} color={disabled ? colors.textMuted : colors.primary} />
        <Text style={[styles.actionText, { color: disabled ? colors.textMuted : colors.text }]}>{text}</Text>
      </TouchableOpacity>
    );
  };

  return (
    <View testID={testID} style={[styles.wrap, compact && styles.wrapCompact, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <View style={styles.head}>
        <Icon name="globe" size={14} color={colors.primary} />
        <Text style={[styles.title, { color: colors.textSecondary }]}>{SOURCE_LABEL[source.role] ?? 'Download options'}</Text>
      </View>
      <View style={styles.facts}>
        {facts.map((fact) => (
          <Text key={fact.label} testID={`${testID}-fact-${fact.label.toLowerCase()}`} style={[styles.fact, { color: colors.textSecondary }]}>
            {`${fact.label}: ${fact.value}`}
          </Text>
        ))}
      </View>
      {link ? (
        <TouchableOpacity
          testID={`${testID}-link`}
          accessibilityRole="link"
          accessibilityLabel={`Open source page ${link}`}
          onPress={() => { void open(link, 'Opened the source page in the browser.'); }}
          style={styles.linkRow}
        >
          <Icon name="external-link" size={13} color={colors.primary} />
          <Text style={[styles.link, { color: colors.primary }]} numberOfLines={1}>{link}</Text>
        </TouchableOpacity>
      ) : (
        <Text style={[styles.fact, { color: colors.textMuted }]}>Source: not known</Text>
      )}
      {source.gated && (
        <Text testID={`${testID}-gated`} style={[styles.note, { color: colors.warning }]}>
          Gated file. Sign in on the publisher page before you download it.
        </Text>
      )}
      <View style={styles.actions}>
        {action({ id: 'open', icon: 'external-link', text: 'Open download in browser', onPress: () => { void onOpenDownload(); }, disabled: importing })}
        {action({ id: 'page', icon: 'file-text', text: 'View model page', onPress: () => { void onViewPage(); }, disabled: importing })}
        {action({ id: 'copy', icon: copied ? 'check' : 'copy', text: copied ? 'Copied' : 'Copy public link', onPress: onCopy, disabled: importing })}
        {showImport && action({ id: 'import', icon: 'upload', text: importing ? 'Importing…' : 'Import downloaded file', onPress: () => { void onImport(); }, disabled: importing })}
      </View>
      {importing && busy && (
        <View style={styles.progressRow} testID={`${testID}-progress`}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={[styles.fact, { color: colors.textSecondary }]} numberOfLines={1}>
            {`Checking and importing ${busy.fileName} ${Math.round(busy.fraction * 100)}%`}
          </Text>
        </View>
      )}
      {!!note && (
        <Text testID={`${testID}-note`} style={[styles.note, { color: note.tone === 'error' ? colors.error : note.tone === 'ok' ? colors.success : colors.textSecondary }]}>
          {note.text}
        </Text>
      )}
    </View>
  );
};

const createStyles = (_colors: ThemeColors) => ({
  wrap: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    gap: SPACING.xs,
  },
  wrapCompact: { marginHorizontal: 0, marginBottom: SPACING.xs },
  head: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs },
  title: { ...TYPOGRAPHY.label, textTransform: 'uppercase' as const },
  facts: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, columnGap: SPACING.md, rowGap: 2 },
  fact: { ...TYPOGRAPHY.meta },
  linkRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs, minHeight: 36 },
  link: { ...TYPOGRAPHY.meta, flex: 1, textDecorationLine: 'underline' as const },
  actions: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs, marginTop: 2 },
  action: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    minHeight: 48,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderWidth: 1,
    borderRadius: 8,
  },
  actionDisabled: { opacity: 0.6 },
  actionText: { ...TYPOGRAPHY.meta },
  progressRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs },
  note: { ...TYPOGRAPHY.meta },
});

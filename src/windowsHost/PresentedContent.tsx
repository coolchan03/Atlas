/**
 * The body of a docked or expanded item in the Windows app: a tool through the widget host (the same instance as everywhere
 * else), code with the shared code viewer, a saved artifact by its format
 * (code, Markdown, or plain text for tables, HTML and notes). It reads the artifact's latest version from the store, so it stays
 * current while the chat beside it saves new versions. One renderer for both presentations.
 */
import React from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useArtifacts } from '../artifacts/store';
import { CodeBlockView } from '../components/codeView/CodeBlockView';
import { MarkdownText } from '../components/MarkdownText';
import { WidgetFrame } from '../widgets/host';
import type { PresentedItem } from './workspacePresentation';

export function PresentedContent({ item }: { item: PresentedItem }) {
  const { colors } = useTheme();
  const artifact = useArtifacts((s) => (item.artifactId ? s.artifacts.find((a) => a.id === item.artifactId) : undefined));
  let body: React.ReactNode;
  if (item.kind === 'widget' && item.instanceId) {
    body = <WidgetFrame instanceId={item.instanceId} presentation="workspace" bare />;
  } else if (item.kind === 'code' && item.code !== undefined) {
    body = <CodeBlockView code={item.code} info={item.info} saveable={false} />;
  } else if (artifact) {
    const text = artifact.revisions[artifact.revisions.length - 1]?.text ?? '';
    if (artifact.format === 'code') body = <CodeBlockView code={text} info={[artifact.language ?? 'text', artifact.title].join(' ')} saveable={false} />;
    else if (artifact.format === 'markdown') body = <MarkdownText>{text}</MarkdownText>;
    else body = <Text selectable style={[styles.plain, { color: colors.text }]}>{text}</Text>;
  } else {
    body = <Text style={[styles.meta, { color: colors.textMuted }]}>This item is no longer saved.</Text>;
  }
  return <ScrollView contentContainerStyle={styles.body} testID="presented-content">{body}</ScrollView>;
}

const styles = StyleSheet.create({
  body: { padding: SPACING.md },
  plain: { ...TYPOGRAPHY.body, fontFamily: 'monospace' },
  meta: { ...TYPOGRAPHY.meta },
});

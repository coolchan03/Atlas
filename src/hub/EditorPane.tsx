/**
 * One open editor for a combined screen (the code editor in Code workspace, the document editor in Documents). It uses the
 * editor widgets the app already has: the same instance is kept while the person switches tabs, so unsaved edits stay.
 */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { openNewFile } from '../artifacts/editorSession';
import { WidgetFrame } from '../widgets/host/WidgetFrame';
import { placedIn, useWidgetInstances } from '../widgets/host/instances';
import '../artifacts/editors/register';

type Kind = 'code' | 'document';
const WIDGET_ID: Record<Kind, string> = { code: 'code-editor', document: 'document-editor' };
/** Where the editor lives in the widget store, one place per kind, so the same file opens again after a tab switch. */
const PLACE: Record<Kind, string> = { code: 'hub:code', document: 'hub:document' };

/** The instance id to show: an editor already open in this hub, or a new empty file. */
export function hubEditorInstance(kind: Kind): string {
  const open = placedIn(useWidgetInstances.getState().instances, PLACE[kind]).filter((i) => i.widgetId === WIDGET_ID[kind]);
  const last = open[open.length - 1];
  return last ? last.id : openNewFile(kind, {}, PLACE[kind]);
}

export const EditorPane: React.FC<{ kind: Kind }> = ({ kind }) => {
  const { colors } = useTheme();
  const [instanceId, setInstanceId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    try {
      setInstanceId(hubEditorInstance(kind));
      setError(null);
    } catch (e) {
      setError((e as Error)?.message || 'The editor could not open.');
    }
  }, [kind]);
  if (error) return <Text style={[styles.note, { color: colors.error }]} testID={`hub-editor-error-${kind}`}>{error}</Text>;
  if (!instanceId) return <ActivityIndicator style={styles.loading} color={colors.primary} />;
  return (
    <View style={styles.fill} testID={`hub-editor-${kind}`}>
      <WidgetFrame instanceId={instanceId} presentation="standalone" bare />
    </View>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0, padding: SPACING.sm },
  loading: { flex: 1 },
  note: { ...TYPOGRAPHY.bodySmall, padding: SPACING.md },
});

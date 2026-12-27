/** Output and artifact center: named outputs, previews and versions kept apart from the transcript (audit H12). */
import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ARTIFACT_KIND_LABEL, artifactsFromWorkItems, groupArtifactsByTitle, useArtifacts } from './artifacts';
import type { WorkItem } from './types';

function when(at: number): string {
  const date = new Date(at);
  return Number.isFinite(date.getTime()) && at > 0 ? date.toLocaleString() : 'time not recorded';
}

export const ArtifactCenterPanel: React.FC<{ items: WorkItem[] }> = ({ items }) => {
  const { colors } = useTheme();
  const saved = useArtifacts((state) => state.artifacts);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const groups = groupArtifactsByTitle([...saved, ...artifactsFromWorkItems(items)]);
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="artifact-center">
      <Text style={[styles.title, { color: colors.text }]}>Outputs and artifacts</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>Finished work names its output here with a preview and a version, separately from the chat text.</Text>
      {groups.length === 0 && <Text style={[styles.meta, { color: colors.textSecondary }]} testID="artifacts-none">No outputs yet. Finished tasks with a named artifact appear here.</Text>}
      {groups.map((group, index) => {
        const open = openKey === group.key;
        const latest = group.latest;
        return (
          <View key={group.key} style={[styles.row, { borderColor: colors.border }]} testID={`artifact-row-${index}`}>
            <TouchableOpacity
              onPress={() => setOpenKey(open ? null : group.key)}
              accessibilityRole="button"
              accessibilityLabel={`${latest.title}, ${ARTIFACT_KIND_LABEL[latest.kind]}, version ${latest.version}`}
              testID={`artifact-toggle-${index}`}
            >
              <Text style={[styles.name, { color: colors.text }]}>{latest.title}</Text>
              <Text style={[styles.meta, { color: colors.textSecondary }]}>
                {ARTIFACT_KIND_LABEL[latest.kind]} · version {latest.version} · {group.versions.length} version{group.versions.length === 1 ? '' : 's'} · {when(latest.updatedAt)}
              </Text>
              <Text style={[styles.meta, { color: colors.textSecondary }]}>{latest.source}</Text>
            </TouchableOpacity>
            <Text style={[styles.meta, { color: colors.textSecondary }]}>{latest.preview}</Text>
            {open && (
              <View style={styles.open} testID={`artifact-detail-${index}`}>
                {!!latest.content && <Text style={[styles.content, { color: colors.text }]}>{latest.content}</Text>}
                {!latest.content && <Text style={[styles.meta, { color: colors.textSecondary }]}>No full preview was saved for this output. Open the task to see the original.</Text>}
                {group.versions.slice(1).map((version) => (
                  <Text key={version.id} style={[styles.meta, { color: colors.textSecondary }]}>
                    Earlier: version {version.version} from {version.source} at {when(version.updatedAt)}.
                  </Text>
                ))}
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3 },
  name: { ...TYPOGRAPHY.bodySmall },
  meta: { ...TYPOGRAPHY.meta },
  row: { borderWidth: 1, borderRadius: 6, padding: SPACING.sm, gap: SPACING.xs },
  open: { gap: SPACING.xs },
  content: { ...TYPOGRAPHY.bodySmall },
});

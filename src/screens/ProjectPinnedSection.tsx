import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { usePins } from '../pins/store';
import { useArtifacts } from '../artifacts/store';
import { useChatStore } from '../stores/chatStore';
import { useProjectStore } from '../stores/projectStore';
import { projectPinnedItems } from '../projects/projectPinnedItems';

/** The project's dashboard of kept answers and artifacts. Each row opens the original, so an edit there shows here too. */
export const ProjectPinnedSection: React.FC<{ projectId: string }> = ({ projectId }) => {
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const pins = usePins((s) => s.pins);
  const artifacts = useArtifacts((s) => s.artifacts);
  const conversations = useChatStore((s) => s.conversations);
  const projects = useProjectStore((s) => s.projects);
  const items = projectPinnedItems(projectId, { pins, artifacts }, { conversations, projects });
  if (!items.length) return null;
  const open = (item: (typeof items)[number]) => {
    if (item.kind === 'artifact') navigation.navigate('Artifacts', { artifactId: item.id });
    else if (item.conversationId) navigation.navigate('Chat', { conversationId: item.conversationId });
  };
  return (
    <View style={styles.box} testID="project-pinned">
      <Text style={[styles.title, { color: colors.text }]}>Pinned from this project</Text>
      {items.map((item) => (
        <TouchableOpacity key={`${item.kind}-${item.id}`} onPress={() => open(item)} accessibilityRole="button" accessibilityLabel={`${item.kind === 'pin' ? 'Pin' : 'Artifact'}: ${item.title}`} testID={`project-pinned-${item.kind}-${item.id}`} style={styles.row}>
          <Text style={[styles.kind, { color: colors.textMuted }]}>{item.kind === 'pin' ? 'Pin' : 'Artifact'}</Text>
          <View style={styles.flex}>
            <Text style={{ color: colors.text }} numberOfLines={2}>{item.title}</Text>
            <Text style={[styles.meta, { color: colors.textMuted }]} numberOfLines={1}>{item.detail}</Text>
          </View>
        </TouchableOpacity>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  box: { gap: SPACING.sm, paddingVertical: SPACING.md },
  title: { ...TYPOGRAPHY.h3 },
  meta: { ...TYPOGRAPHY.meta },
  kind: { ...TYPOGRAPHY.meta, width: 56 },
  row: { flexDirection: 'row', gap: SPACING.sm, alignItems: 'flex-start', minHeight: SIZES.touchTarget, paddingVertical: SPACING.xs },
  flex: { flex: 1 },
});

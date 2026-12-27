/** Shows the independent sources (or search errors) attached to each side of a session. */
import React from 'react';
import { Text, View } from 'react-native';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import type { Session } from './engine';
import type { RoundtableSource } from './types';

const sourceLine = (source: RoundtableSource, index: number): string => {
  const link = source.url ? ` — ${source.url}` : '';
  return `[${index + 1}] ${source.title}${link}\n${source.snippet}`;
};

export const RoundtableResearchPanel: React.FC<{ session: Session }> = ({ session }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const roleIds = Array.from(new Set([...Object.keys(session.researchSources ?? {}), ...Object.keys(session.researchErrors ?? {})]));
  if (!roleIds.length) return null;
  return (
    <View testID="roundtable-research-panel" style={[styles.box, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <Text style={styles.label}>RESEARCH FOR EACH SIDE</Text>
      <Text style={styles.hint}>Each side searched with its own query. Results are snippets; check a source before relying on it.</Text>
      {roleIds.map((roleId) => {
        const roleName = session.roles.find((role) => role.id === roleId)?.name ?? roleId;
        const sources = session.researchSources?.[roleId] ?? [];
        const error = session.researchErrors?.[roleId];
        return (
          <View key={roleId} testID={`roundtable-research-${roleId}`} style={styles.roleBox}>
            <Text style={styles.roleName}>{roleName}</Text>
            {sources.map((source, index) => (
              <Text key={`${roleId}-${index}`} selectable testID={`roundtable-source-${roleId}-${index}`} style={styles.source}>
                {sourceLine(source, index)}
              </Text>
            ))}
            {!!error && <Text testID={`roundtable-research-error-${roleId}`} style={[styles.error, { color: colors.error }]}>{error}</Text>}
          </View>
        );
      })}
    </View>
  );
};

const createStyles = (colors: ThemeColors, _shadows: ThemeShadows) => ({
  box: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm, gap: SPACING.xs },
  label: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  hint: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  roleBox: { gap: 2, marginTop: SPACING.xs },
  roleName: { ...TYPOGRAPHY.label, color: colors.text },
  source: { ...TYPOGRAPHY.meta, color: colors.text },
  error: { ...TYPOGRAPHY.meta },
});

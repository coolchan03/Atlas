/** Saved and archived Roundtables with explicit open, rerun, archive, restore and confirmed delete actions. */
import React, { useState } from 'react';
import { Alert, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { formatById } from './formats';
import type { Session } from './engine';
import { ROUNDTABLE_RETENTION_POLICY, roundtableStorageNote } from './retention';

const sessionMeta = (s: Session): string => {
  const turns = s.turns.filter((t) => !t.hidden).length;
  const state = s.status === 'done' ? 'finished' : s.status === 'error' ? 'failed' : 'can continue';
  return `${turns} turns · ${state}${s.sourceSessionId ? ' · run again' : ''}`;
};

const confirmDelete = (session: Session, onDelete: (id: string) => void) => {
  Alert.alert(
    'Delete roundtable permanently?',
    `"${session.topic}" and its transcript will be removed from this device. This cannot be undone.`,
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => onDelete(session.id) },
    ],
  );
};

const SmallAction: React.FC<{ label: string; icon: string; testID: string; onPress: () => void; danger?: boolean }> = ({ label, icon, testID, onPress, danger }) => {
  const { colors } = useTheme();
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      onPress={onPress}
      style={styles.action}
    >
      <Icon name={icon} size={15} color={danger ? colors.error : colors.text} />
      <Text style={[styles.actionText, { color: danger ? colors.error : colors.text }]}>{label}</Text>
    </TouchableOpacity>
  );
};

export const RoundtableSavedList: React.FC<{
  active: Session[]; archived: Session[]; onOpen: (s: Session) => void; onRerun: (s: Session) => void;
  onArchive: (id: string) => void; onRestore: (id: string) => void; onDelete: (id: string) => void;
}> = ({ active, archived, onOpen, onRerun, onArchive, onRestore, onDelete }) => {
  const { colors } = useTheme();
  const themed = useThemedStyles(createStyles);
  const [showArchived, setShowArchived] = useState(false);
  const note = roundtableStorageNote({ active: active.length, archived: archived.length });
  return (
    <View testID="roundtable-saved-section">
      <Text style={themed.policy} testID="roundtable-retention-policy">{ROUNDTABLE_RETENTION_POLICY}</Text>
      {!!note && <Text style={[themed.warning, { color: colors.error }]} testID="roundtable-storage-warning">{note}</Text>}
      {active.length > 0 && <Text style={themed.label}>SAVED</Text>}
      {active.map((session) => (
        <View key={session.id} style={[themed.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          <TouchableOpacity onPress={() => onOpen(session)} testID={`roundtable-saved-${session.id}`} style={styles.openArea} accessibilityRole="button">
            <Text style={themed.name} numberOfLines={1}>{formatById(session.formatId)?.label ?? 'Roundtable'}: {session.topic}</Text>
            <Text style={themed.hint}>{sessionMeta(session)}</Text>
          </TouchableOpacity>
          <View style={styles.actions}>
            <SmallAction label="Run again" icon="refresh-cw" testID={`roundtable-rerun-saved-${session.id}`} onPress={() => onRerun(session)} />
            <SmallAction label="Archive" icon="archive" testID={`roundtable-archive-${session.id}`} onPress={() => onArchive(session.id)} />
            <SmallAction label="Delete" icon="trash-2" testID={`roundtable-delete-${session.id}`} onPress={() => confirmDelete(session, onDelete)} danger />
          </View>
        </View>
      ))}
      {archived.length > 0 && (
        <TouchableOpacity
          onPress={() => setShowArchived((value) => !value)}
          style={styles.archivedToggle}
          accessibilityRole="button"
          accessibilityState={{ expanded: showArchived }}
          testID="roundtable-archived-toggle"
        >
          <Text style={themed.label}>ARCHIVED ({archived.length})</Text>
          <Icon name={showArchived ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} />
        </TouchableOpacity>
      )}
      {showArchived && archived.map((session) => (
        <View key={session.id} style={[themed.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`roundtable-archived-${session.id}`}>
          <Text style={themed.name} numberOfLines={1}>{formatById(session.formatId)?.label ?? 'Roundtable'}: {session.topic}</Text>
          <Text style={themed.hint}>{sessionMeta(session)}</Text>
          <View style={styles.actions}>
            <SmallAction label="Restore" icon="rotate-ccw" testID={`roundtable-restore-${session.id}`} onPress={() => onRestore(session.id)} />
            <SmallAction label="Run again" icon="refresh-cw" testID={`roundtable-rerun-archived-${session.id}`} onPress={() => onRerun(session)} />
            <SmallAction label="Delete" icon="trash-2" testID={`roundtable-delete-archived-${session.id}`} onPress={() => confirmDelete(session, onDelete)} danger />
          </View>
        </View>
      ))}
    </View>
  );
};

const styles = {
  openArea: { minHeight: SIZES.touchTarget, padding: SPACING.sm, justifyContent: 'center' as const },
  actions: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs, paddingHorizontal: SPACING.sm, paddingBottom: SPACING.sm },
  action: { minHeight: SIZES.touchTarget, flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs, paddingHorizontal: SPACING.sm, borderRadius: 8 },
  actionText: { ...TYPOGRAPHY.bodySmall },
  archivedToggle: { minHeight: SIZES.touchTarget, flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const },
};

const createStyles = (colors: ThemeColors, _shadows: ThemeShadows) => ({
  policy: { ...TYPOGRAPHY.meta, color: colors.textSecondary, marginTop: SPACING.md },
  warning: { ...TYPOGRAPHY.meta },
  label: { ...TYPOGRAPHY.meta, color: colors.textSecondary, marginTop: SPACING.md },
  name: { ...TYPOGRAPHY.h2, color: colors.text },
  hint: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  card: { borderWidth: 1, borderRadius: 8, marginTop: SPACING.xs },
});

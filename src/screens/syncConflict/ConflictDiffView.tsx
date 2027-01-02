/** Side-by-side version columns and a plain line diff for one sync conflict. Reused by the full conflict screen. */
import React from 'react';
import { Text, View } from 'react-native';
import { useTheme, useThemedStyles, type ThemeColors } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import type { ConflictComparison, DiffLine, StoreComparison } from '../../services/nearbySync/conflictDetails';

const DIFF_MARK: Record<DiffLine['kind'], string> = { same: ' ', added: '+', removed: '-' };

function diffColor(kind: DiffLine['kind'], colors: ThemeColors): string {
  if (kind === 'added') return colors.success;
  if (kind === 'removed') return colors.error;
  return colors.textSecondary;
}

export interface DiffViewProps { lines: DiffLine[]; testID: string }

/** Unified text diff: removed lines with "-", added lines with "+", unchanged lines indented. */
export const DiffLinesView: React.FC<DiffViewProps> = ({ lines, testID }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const changed = lines.filter((line) => line.kind !== 'same');
  if (changed.length === 0) {
    return <Text testID={testID} style={[styles.same, { color: colors.textSecondary }]}>No line differences.</Text>;
  }
  const shown = lines.length > 90 ? [...lines.slice(0, 90), { kind: 'same' as const, text: '… (more lines not shown)' }] : lines;
  return (
    <View testID={testID}>
      {shown.map((line, index) => (
        <Text key={`${index}-${line.kind}`} testID={`${testID}-line-${index}`} selectable
          style={[styles.diffLine, { color: diffColor(line.kind, colors) }]}>
          {`${DIFF_MARK[line.kind]} ${line.text}`}
        </Text>
      ))}
    </View>
  );
};

export interface VersionColumn { title: string; device?: string; editedAt?: string; text: string }
export interface SideBySideProps { left: VersionColumn; right: VersionColumn; testID: string }

/** Two versions next to each other, each with its device label, edit time and text preview. */
export const SideBySideVersions: React.FC<SideBySideProps> = ({ left, right, testID }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const prefix = testID === 'store-versions' ? 'store' : 'conflict';
  const columns = [{ side: 'left', role: 'original', column: left }, { side: 'right', role: 'copy', column: right }] as const;
  return (
    <View style={styles.columns} testID={testID}>
      {columns.map(({ side, role, column }) => (
        <View key={side} style={[styles.column, { borderColor: colors.border }]} testID={`${testID}-${side}`}>
          <Text style={[styles.columnTitle, { color: colors.text }]}>{column.title}</Text>
          {column.device ? <Text testID={`${prefix}-${role}-device`} style={[styles.meta, { color: colors.textSecondary }]}>{column.device}</Text> : null}
          {column.editedAt ? <Text testID={`${prefix}-${role}-edited`} style={[styles.meta, { color: colors.textMuted }]}>{formatEditTime(column.editedAt)}</Text> : null}
          <Text testID={`${testID}-${side}-text`} style={[styles.versionText, { color: colors.text }]} numberOfLines={14} selectable>
            {column.text || '(no text)'}
          </Text>
        </View>
      ))}
    </View>
  );
};

export function formatEditTime(value: string): string {
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toLocaleString() : value;
}

/** Comparison block for a chat, project or agent conflict. */
export const ConflictComparisonView: React.FC<{ comparison: ConflictComparison }> = ({ comparison }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const left: VersionColumn = comparison.original
    ? { title: 'Original version', device: comparison.original.device, editedAt: comparison.original.editedAt, text: comparison.original.text }
    : { title: 'Original version', device: 'Device not recorded', text: 'The original item is not on this phone.' };
  const right: VersionColumn = comparison.copy
    ? { title: 'Conflict copy', device: comparison.copy.device, editedAt: comparison.copy.editedAt, text: comparison.copy.text }
    : { title: 'Conflict copy', text: 'The conflict copy is not on this phone.' };
  return (
    <View style={styles.comparison} testID="conflict-comparison">
      <Text testID="conflict-affected-type" style={[styles.summary, { color: colors.textSecondary }]}>
        {`${comparison.affectedType} · +${comparison.added} added, -${comparison.removed} removed`}
      </Text>
      {comparison.clockSkew.note ? (
        <Text testID="conflict-clock-note" style={[styles.skew, { color: comparison.clockSkew.suspect ? colors.warning : colors.textSecondary }]}>
          {comparison.clockSkew.note}
        </Text>
      ) : null}
      <SideBySideVersions left={left} right={right} testID="conflict-versions" />
      <Text style={[styles.diffTitle, { color: colors.textSecondary }]}>Changes from original to conflict copy</Text>
      <DiffLinesView lines={comparison.diff} testID="conflict-diff" />
    </View>
  );
};

/** Comparison block for a whole store that sync replaced with the other device's copy. */
export const StoreComparisonView: React.FC<{ comparison: StoreComparison }> = ({ comparison }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.comparison} testID="store-comparison">
      <Text testID="store-affected-type" style={[styles.summary, { color: colors.textSecondary }]}>
        {`Replaced app data · +${comparison.added} added, -${comparison.removed} removed`}
      </Text>
      {comparison.clockSkew.note ? (
        <Text testID="store-clock-note" style={[styles.skew, { color: comparison.clockSkew.suspect ? colors.warning : colors.textSecondary }]}>
          {comparison.clockSkew.note}
        </Text>
      ) : null}
      <SideBySideVersions testID="store-versions" left={{
        title: 'Earlier version kept', device: 'This device', text: comparison.earlierText,
      }} right={{
        title: 'Version now on this phone', device: 'From the other device', text: comparison.currentText,
      }} />
      <Text style={[styles.diffTitle, { color: colors.textSecondary }]}>Changes from earlier version to what is stored now</Text>
      <DiffLinesView lines={comparison.diff} testID="store-diff" />
    </View>
  );
};

const createStyles = () => ({
  columns: { flexDirection: 'row' as const, gap: SPACING.sm, alignItems: 'flex-start' as const },
  column: { flex: 1, borderWidth: 1, borderRadius: 8, padding: SPACING.sm, gap: SPACING.xxs, minWidth: 0 },
  columnTitle: { ...TYPOGRAPHY.label },
  meta: { ...TYPOGRAPHY.metaSmall },
  versionText: { ...TYPOGRAPHY.meta, fontFamily: 'monospace' },
  comparison: { marginTop: SPACING.sm, gap: SPACING.xs },
  summary: { ...TYPOGRAPHY.meta },
  skew: { ...TYPOGRAPHY.metaSmall },
  diffTitle: { ...TYPOGRAPHY.label, marginTop: SPACING.xs },
  same: { ...TYPOGRAPHY.meta },
  diffLine: { ...TYPOGRAPHY.meta, fontFamily: 'monospace' },
});

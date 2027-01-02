import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { Button } from './Button';
import { CopyButton } from './CopyButton';
import { appVersionLabel } from '../utils/appVersion';
import { useReleaseCheck } from '../services/release/releaseCheckStore';
import {
  RELEASE_CHECK_ITEMS, RELEASE_PLATFORM_LABEL, RELEASE_PLATFORM_ORDER, RELEASE_STATUS_LABEL,
  buildReleaseCheckReport, cycleReleaseCheck, releaseCheckKey, releaseStatusFor, summarizeReleaseChecks,
  type ReleaseCheckItem, type ReleaseCheckStatus,
} from '../services/release/releaseChecklist';

function ReleaseCheckRow({ item, status, onChoose, colors }: {
  item: ReleaseCheckItem; status: ReleaseCheckStatus; onChoose: (choice: 'pass' | 'fail') => void; colors: ReturnType<typeof useTheme>['colors'];
}) {
  const activeColor = (choice: 'pass' | 'fail', active: boolean) => {
    if (!active) return colors.textSecondary;
    return choice === 'pass' ? colors.primary : colors.error;
  };
  return (
    <View style={[styles.row, { borderColor: colors.border }]}>
      <Text style={[styles.itemTitle, { color: colors.text }]}>{item.title}</Text>
      <Text style={[styles.steps, { color: colors.textSecondary }]}>{item.steps}</Text>
      <Text testID={`release-check-status-${item.id}`} style={[styles.status, { color: activeColor(status === 'fail' ? 'fail' : 'pass', status !== 'untested') }]}>
        {RELEASE_STATUS_LABEL[status]}
      </Text>
      <View style={styles.actions}>
        {(['pass', 'fail'] as const).map((choice) => (
          <Pressable key={choice} testID={`release-check-${choice}-${item.id}`} accessibilityRole="button"
            accessibilityLabel={`${choice === 'pass' ? 'Pass' : 'Fail'} ${item.title}`}
            accessibilityState={{ selected: status === choice }}
            onPress={() => onChoose(choice)}
            style={[styles.choice, { borderColor: activeColor(choice, status === choice) }]}>
            <Text style={{ color: activeColor(choice, status === choice) }}>{choice === 'pass' ? 'Pass' : 'Fail'}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** Manual release checks on Self-check. Ticks stay on this device; they do not edit release evidence. */
export function ReleaseCheckSection() {
  const { colors } = useTheme();
  const version = appVersionLabel();
  const statuses = useReleaseCheck((s) => s.statuses);
  const setStatus = useReleaseCheck((s) => s.setStatus);
  const reset = useReleaseCheck((s) => s.reset);
  const counts = summarizeReleaseChecks(statuses, version);
  const report = useMemo(() => buildReleaseCheckReport(version, statuses), [version, statuses]);
  return (
    <View testID="release-check" style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>Release check</Text>
      <Text style={[styles.note, { color: colors.textSecondary }]}>
        Run these checks on a real phone, Windows PC or browser. Mark Pass only for what you saw. This checklist stays on this device and does not change the release evidence files.
      </Text>
      <Text testID="release-check-summary" style={[styles.summary, { color: colors.text }]}>{`${counts.pass} passed · ${counts.fail} failed · ${counts.untested} not run`}</Text>
      {RELEASE_PLATFORM_ORDER.map((platform) => (
        <View key={platform} style={styles.group}>
          <Text accessibilityRole="header" style={[styles.platform, { color: colors.text }]}>{RELEASE_PLATFORM_LABEL[platform]}</Text>
          {RELEASE_CHECK_ITEMS.filter((item) => item.platform === platform).map((item) => {
            const status = releaseStatusFor(statuses, version, item.id);
            const key = releaseCheckKey(version, item.id);
            return <ReleaseCheckRow key={item.id} item={item} status={status} colors={colors}
              onChoose={(choice) => setStatus(key, cycleReleaseCheck(status, choice))} />;
          })}
        </View>
      ))}
      <CopyButton text={report} label="Copy checklist report" testID="release-check-copy" />
      <Button title="Reset checks" size="small" variant="ghost" onPress={reset} testID="release-check-reset" />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACING.sm, padding: SPACING.md, borderWidth: 1, borderRadius: 12 },
  heading: { ...TYPOGRAPHY.h3 },
  note: { ...TYPOGRAPHY.bodySmall },
  summary: { ...TYPOGRAPHY.body },
  group: { gap: SPACING.sm, marginTop: SPACING.sm },
  platform: { ...TYPOGRAPHY.h3 },
  row: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm, gap: SPACING.xs },
  itemTitle: { ...TYPOGRAPHY.body },
  steps: { ...TYPOGRAPHY.bodySmall },
  status: { ...TYPOGRAPHY.bodySmall },
  actions: { flexDirection: 'row', gap: SPACING.sm },
  choice: { minHeight: SIZES.touchTarget, minWidth: 64, borderWidth: 1, borderRadius: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: SPACING.sm },
});

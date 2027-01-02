import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useAppStore } from '../../stores/appStore';
import { useProjectStore } from '../../stores/projectStore';
import { useRemoteServerStore } from '../../stores/remoteServerStore';
import { useBackupReminder } from '../../atlasTools/backupReminder';
import { useFirstRunStore } from '../../stores/firstRunStore';
import { useSkills } from '../../skills/skillsStore';
import { nearbySync } from '../../services/nearbySync';
import { pendingFirstRunSteps, type FirstRunFacts, type FirstRunStepId } from '../../services/firstRun/firstRunSteps';
import { useTheme } from '../../theme';
import { TYPOGRAPHY, SPACING, FONTS } from '../../constants';
import { SIZES } from '../../design/tokens';

/** The app's own state, read as the five first-run facts. A paired phone is asked of the sync service once on mount. */
export function useFirstRunFacts(): FirstRunFacts {
  const downloadedModels = useAppStore((s) => s.downloadedModels);
  const remoteServers = useRemoteServerStore((s) => s.servers);
  const hasProject = useProjectStore((s) => s.projects.some((p) => !p.id.startsWith('default-')));
  const hasSkill = useSkills((s) => s.skills.length > 0);
  const hasBackup = useBackupReminder((s) => s.lastBackupAt !== null);
  const [hasPairedDevice, setHasPairedDevice] = useState(false);

  useEffect(() => {
    let live = true;
    nearbySync.refreshPeers()
      .then((peers) => { if (live) setHasPairedDevice(peers.length > 0); })
      .catch(() => undefined);
    return () => { live = false; };
  }, []);

  return {
    hasModel: downloadedModels.length > 0 || remoteServers.length > 0,
    hasProject,
    hasSkill,
    hasPairedDevice,
    hasBackup,
  };
}

interface FirstRunChecklistProps {
  onStepPress: (id: FirstRunStepId) => void;
}

/** Short, skippable first steps. Each one leaves the list once it is done or skipped; the card disappears with the last. */
export const FirstRunChecklist: React.FC<FirstRunChecklistProps> = ({ onStepPress }) => {
  const { colors } = useTheme();
  const facts = useFirstRunFacts();
  const skipped = useFirstRunStore((s) => s.skipped);
  const skipStep = useFirstRunStore((s) => s.skipStep);
  const steps = pendingFirstRunSteps(facts, skipped);

  if (steps.length === 0) return null;

  return (
    <View testID="first-run-checklist" style={[styles.card, { borderColor: colors.border }]}>
      <Text style={[styles.heading, { color: colors.textMuted }]}>First steps</Text>
      {steps.map((step) => (
        <View key={step.id} testID={`first-run-${step.id}`} style={styles.row}>
          <TouchableOpacity style={styles.body} onPress={() => onStepPress(step.id)} accessibilityRole="button" accessibilityLabel={`${step.title}. ${step.subtitle}`}>
            <Text style={[styles.title, { color: colors.text }]}>{step.title}</Text>
            <Text style={[styles.subtitle, { color: colors.textMuted }]}>{step.subtitle}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => skipStep(step.id)} accessibilityRole="button" accessibilityLabel={`Skip ${step.title}`} style={styles.skipButton} hitSlop={8}>
            <Text style={[styles.skip, { color: colors.textMuted }]}>Skip</Text>
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    marginBottom: SPACING.md,
  },
  heading: {
    ...TYPOGRAPHY.meta,
    fontFamily: FONTS.mono,
    marginBottom: SPACING.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SPACING.sm,
    gap: SPACING.md,
  },
  body: {
    flex: 1,
    minHeight: SIZES.touchTarget,
    justifyContent: 'center' as const,
  },
  skipButton: {
    minWidth: SIZES.touchTarget,
    minHeight: SIZES.touchTarget,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: SPACING.xs,
  },
  title: {
    ...TYPOGRAPHY.bodySmall,
    fontFamily: FONTS.mono,
  },
  subtitle: {
    ...TYPOGRAPHY.meta,
    fontFamily: FONTS.mono,
  },
  skip: {
    ...TYPOGRAPHY.meta,
    fontFamily: FONTS.mono,
  },
});

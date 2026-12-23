/**
 * Guided example workflows (audit H29): the tested starting points, each with a prerequisite check. A workflow that
 * is not ready says exactly what is missing; a ready one can be started with one tap when the host passes onStart.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { GUIDED_WORKFLOWS, workflowReadiness, type GuidedWorkflow, type GuidedWorkflowState } from '../design/guidedWorkflows';
import { scopeSummary } from '../design/permissions';

export interface GuidedWorkflowsCardProps {
  state: GuidedWorkflowState;
  onStart?: (workflow: GuidedWorkflow) => void;
  /** Optional link for fixing a missing prerequisite; gets the workflow whose button was tapped. */
  onFixPrerequisites?: (workflow: GuidedWorkflow) => void;
  testID?: string;
}

export const GuidedWorkflowsCard: React.FC<GuidedWorkflowsCardProps> = ({ state, onStart, onFixPrerequisites, testID = 'guided-workflows' }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.wrap} testID={testID}>
      {GUIDED_WORKFLOWS.map((workflow) => {
        const { ready, missing } = workflowReadiness(workflow, state);
        return (
          <View key={workflow.id} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} testID={`${testID}-${workflow.id}`}>
            <Text style={[styles.title, { color: colors.text }]}>{workflow.title}</Text>
            <Text style={[styles.goal, { color: colors.textSecondary }]}>{workflow.goal}</Text>
            <Text style={[styles.meta, { color: colors.textMuted }]}>{`Can use: ${scopeSummary(workflow.scopes)}`}</Text>
            {ready ? (
              <View style={styles.row}>
                <Icon name="check-circle" size={SIZES.icon.sm} color={colors.success} />
                <Text style={[styles.ready, { color: colors.success }]}>Ready to start</Text>
              </View>
            ) : (
              <View testID={`${testID}-missing-${workflow.id}`}>
                <Text style={[styles.missingTitle, { color: colors.warning }]}>Needs setup first:</Text>
                {missing.map((item) => <Text key={item} style={[styles.meta, { color: colors.textSecondary }]}>{`- ${item}`}</Text>)}
              </View>
            )}
            <View style={styles.row}>
              <TouchableOpacity
                testID={`${testID}-start-${workflow.id}`}
                accessibilityRole="button"
                accessibilityLabel={`Start: ${workflow.title}`}
                accessibilityHint={ready ? workflow.starter : missing.join('. ')}
                accessibilityState={{ disabled: !ready || !onStart }}
                disabled={!ready || !onStart}
                onPress={() => onStart?.(workflow)}
                style={[styles.button, { borderColor: ready && onStart ? colors.primary : colors.border }]}
              >
                <Text style={[styles.buttonText, { color: ready && onStart ? colors.primary : colors.textMuted }]}>{ready ? 'Start' : 'Not ready'}</Text>
              </TouchableOpacity>
              {!ready && onFixPrerequisites && (
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Set up: ${workflow.title}`} accessibilityHint={missing.join('. ')} onPress={() => onFixPrerequisites(workflow)} testID={`${testID}-fix-${workflow.id}`}>
                  <Text style={[styles.link, { color: colors.primary }]}>Set it up</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: SPACING.md },
  card: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, gap: SPACING.xs },
  title: { ...TYPOGRAPHY.body },
  goal: { ...TYPOGRAPHY.bodySmall },
  meta: { ...TYPOGRAPHY.meta },
  missingTitle: { ...TYPOGRAPHY.meta, marginTop: SPACING.xs },
  ready: { ...TYPOGRAPHY.meta },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: SPACING.sm, marginTop: SPACING.xs },
  button: { borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, minHeight: 36, justifyContent: 'center' },
  buttonText: { ...TYPOGRAPHY.label },
  link: { ...TYPOGRAPHY.label },
});

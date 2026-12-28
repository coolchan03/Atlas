/**
 * Starter list (HOME-03): the guided starting points on one surface with hairline dividers. Each row shows a title,
 * one short line, a readiness icon and its own controls. A row that is ready opens an editable draft (never sends);
 * a blocked row says what is missing inline and links to the screen that fixes it. Details open on request.
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SIZES, SPACING, TYPOGRAPHY, radius } from '../design/tokens';
import { FONT_SIZE } from '../constants';
import { scopeSummary } from '../design/permissions';
import {
  GUIDED_WORKFLOWS,
  workflowReadiness,
  type GuidedWorkflow,
  type GuidedWorkflowState,
} from '../design/guidedWorkflows';

/** Side padding inside a starter row (12dp, HOME-03). */
export const STARTER_ROW_PADDING = 12;

export interface GuidedWorkflowsCardProps {
  state: GuidedWorkflowState;
  onStart?: (workflow: GuidedWorkflow) => void;
  /** Optional link for fixing a missing prerequisite; gets the workflow whose button was tapped. */
  onFixPrerequisites?: (workflow: GuidedWorkflow) => void;
  testID?: string;
  /** Favorite ids, shown as a star toggle on each row when onToggleFavorite is set. */
  favorites?: readonly string[];
  onToggleFavorite?: (workflow: GuidedWorkflow) => void;
}

export interface StarterRowProps {
  workflow: GuidedWorkflow;
  state: GuidedWorkflowState;
  onStart?: (workflow: GuidedWorkflow) => void;
  onFixPrerequisites?: (workflow: GuidedWorkflow) => void;
  testIDPrefix?: string;
  favorite?: boolean;
  onToggleFavorite?: (workflow: GuidedWorkflow) => void;
  /** Show the expand control and detail panel (Home list). Hidden in the compact See all list. */
  showDetails?: boolean;
  /** Draw a hairline under the row (every row except the last in its list). */
  divider?: boolean;
}

/** One starter row: tap to open an editable draft, tap the info button to see detail and access. */
export const StarterRow: React.FC<StarterRowProps> = ({
  workflow, state, onStart, onFixPrerequisites, testIDPrefix = 'guided-workflows',
  favorite = false, onToggleFavorite, showDetails = true, divider = true,
}) => {
  const { colors } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const { ready, missing } = workflowReadiness(workflow, state);
  const access = scopeSummary(workflow.scopes);
  const canStart = ready && !!onStart;
  const title = workflow.title;
  const preview = workflow.preview;
  const rowLabel = `${title}. ${preview}`;
  const rowHint = ready
    ? `Opens an editable draft. Nothing is sent. Can use: ${access}.`
    : `Needs: ${missing.join('. ')}`;
  return (
    <View
      testID={`${testIDPrefix}-${workflow.id}`}
      style={divider ? [styles.rowWrap, { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth }] : styles.rowWrap}
    >
      <View style={styles.rowTop}>
        <Pressable
          testID={`${testIDPrefix}-start-${workflow.id}`}
          accessibilityRole="button"
          accessibilityLabel={rowLabel}
          accessibilityHint={rowHint}
          accessibilityState={{ disabled: !canStart }}
          disabled={!canStart}
          onPress={() => onStart?.(workflow)}
          style={({ pressed, focused }: any) => [
            styles.rowMain,
            (pressed || focused) && { backgroundColor: colors.surfaceHover },
          ]}
        >
          <View style={[styles.rowIcon, { backgroundColor: colors.surfaceLight }]}>
            <Icon name={workflow.icon} size={SIZES.icon.md} color={colors.primary} />
          </View>
          <View style={styles.rowText}>
            <Text style={[styles.rowTitle, { color: colors.text }]}>{title}</Text>
            <Text style={[styles.rowPreview, { color: colors.textSecondary }]}>{preview}</Text>
            {!ready && (
              <Text testID={`${testIDPrefix}-missing-${workflow.id}`} style={[styles.blockedText, { color: colors.textSecondary }]}>
                {`Needs: ${missing.join(' · ')}`}
              </Text>
            )}
          </View>
          {ready ? (
            <Icon
              name="check-circle"
              size={SIZES.icon.sm}
              color={colors.success}
              accessibilityLabel="Ready to start"
              testID={`${testIDPrefix}-ready-${workflow.id}`}
            />
          ) : (
            <Icon name="alert-circle" size={SIZES.icon.sm} color={colors.warning} />
          )}
        </Pressable>
        {!ready && onFixPrerequisites && (
          <Pressable
            testID={`${testIDPrefix}-fix-${workflow.id}`}
            accessibilityRole="button"
            accessibilityLabel={`Set up ${title}: ${missing[0] ?? 'needs setup'}`}
            onPress={() => onFixPrerequisites(workflow)}
            style={({ pressed }: any) => [styles.textButton, pressed && { backgroundColor: colors.surfaceHover }]}
          >
            <Text style={[styles.fixText, { color: colors.primary }]}>Set up</Text>
          </Pressable>
        )}
        {showDetails && (
          <Pressable
            testID={`${testIDPrefix}-details-${workflow.id}`}
            accessibilityRole="button"
            accessibilityLabel={expanded ? `Hide details for ${title}` : `Show details for ${title}`}
            accessibilityState={{ expanded }}
            onPress={() => setExpanded((value) => !value)}
            style={({ pressed }: any) => [styles.iconButton, pressed && { backgroundColor: colors.surfaceHover }]}
          >
            <Icon name={expanded ? 'chevron-up' : 'info'} size={SIZES.icon.sm} color={colors.textMuted} />
          </Pressable>
        )}
        {onToggleFavorite && (
          <Pressable
            testID={`${testIDPrefix}-fav-${workflow.id}`}
            accessibilityRole="button"
            accessibilityLabel={favorite ? `Remove ${title} from favorites` : `Add ${title} to favorites`}
            accessibilityState={{ selected: favorite }}
            onPress={() => onToggleFavorite(workflow)}
            style={({ pressed }: any) => [styles.iconButton, pressed && { backgroundColor: colors.surfaceHover }]}
          >
            <Icon name="star" size={SIZES.icon.sm} color={favorite ? colors.primary : colors.textMuted} />
          </Pressable>
        )}
      </View>
      {showDetails && expanded && (
        <View testID={`${testIDPrefix}-detail-${workflow.id}`} style={[styles.detail, { borderTopColor: colors.border }]}>
          <Text style={[styles.detailText, { color: colors.textSecondary }]}>{workflow.detail}</Text>
          <Text style={[styles.detailMeta, { color: colors.textMuted }]}>{`Can use: ${access}`}</Text>
        </View>
      )}
    </View>
  );
};

/** The one-surface divided list of starters. */
export const GuidedWorkflowsCard: React.FC<GuidedWorkflowsCardProps> = ({
  state, onStart, onFixPrerequisites, testID = 'guided-workflows', favorites, onToggleFavorite,
}) => {
  const { colors, shape } = useTheme();
  const items = GUIDED_WORKFLOWS;
  return (
    <View
      testID={testID}
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius('lg', shape.radius) }]}
    >
      {items.map((workflow, index) => (
        <StarterRow
          key={workflow.id}
          workflow={workflow}
          state={state}
          onStart={onStart}
          onFixPrerequisites={onFixPrerequisites}
          testIDPrefix={testID}
          favorite={!!favorites?.includes(workflow.id)}
          onToggleFavorite={onToggleFavorite}
          divider={index < items.length - 1}
        />
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  rowWrap: { width: '100%' },
  rowTop: { flexDirection: 'row', alignItems: 'flex-start', minHeight: 64 },
  rowMain: {
    flex: 1, minWidth: 0, minHeight: 72, flexDirection: 'row', alignItems: 'center',
    gap: SPACING.sm + 2, paddingHorizontal: STARTER_ROW_PADDING, paddingVertical: 10,
  },
  rowIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, minWidth: 0, gap: 1 },
  rowTitle: { ...TYPOGRAPHY.body },
  rowPreview: { ...TYPOGRAPHY.bodySmall },
  blockedText: { ...TYPOGRAPHY.meta, fontSize: FONT_SIZE.small, marginTop: 2 },
  textButton: {
    minWidth: 48, minHeight: SIZES.touchTarget, paddingHorizontal: SPACING.sm,
    alignItems: 'center', justifyContent: 'center',
  },
  fixText: { ...TYPOGRAPHY.bodySmall },
  iconButton: {
    width: SIZES.touchTarget, height: SIZES.touchTarget,
    alignItems: 'center', justifyContent: 'center',
  },
  detail: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: STARTER_ROW_PADDING, paddingVertical: 10, gap: 4 },
  detailText: { ...TYPOGRAPHY.bodySmall, lineHeight: 19 },
  detailMeta: { ...TYPOGRAPHY.meta, fontSize: FONT_SIZE.small },
});

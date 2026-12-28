/**
 * One compact status line above the composer (CHAT-02): activity glyph, the real current stage and
 * Pause/Resume on one line. Details open only on request. The stage text is the single live region;
 * Stop stays in the send position of the composer.
 */
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../theme';
import { SIZES } from '../../design/tokens';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { useLiveProgress } from '../../services/progress/liveProgress';
import { pauseReply, resumeReply, useReplyControl } from '../../workcenter/replyControl';
import { liveStageText, selectChatStage, type ChatStageInput } from './statusStrip';

export interface ChatStatusStripProps extends Omit<ChatStageInput, 'paused' | 'liveRunning' | 'livePhase' | 'liveDetail' | 'liveStepText' | 'liveStepDetail'> {
  chatId?: string | null;
  /** Expanded details (live steps, image preview, timing). Mounted only after the person opens them. */
  details?: React.ReactNode;
}

export const ChatStatusStrip: React.FC<ChatStatusStripProps> = (props) => {
  const { chatId, details, ...stageProps } = props;
  const { colors } = useTheme();
  const run = useLiveProgress((s) => (chatId ? s.runs[chatId] : undefined));
  const paused = useReplyControl((s) => (chatId ? !!s.paused[chatId] : false));
  const [expanded, setExpanded] = useState(false);
  const stage = selectChatStage({ ...stageProps, ...liveStageText(run), paused });
  const stageKey = stage ? `${stage.key}:${stage.label}` : '';
  const announcedRef = useRef('');
  const hadStageRef = useRef(false);

  // A new run starts with the details closed: they open only on request.
  useEffect(() => {
    if (stage && !hadStageRef.current) setExpanded(false);
    hadStageRef.current = !!stage;
  }, [stage]);

  // Announce each stage transition once on iOS; Android announces through the single live region.
  useEffect(() => {
    if (!stage) { announcedRef.current = ''; return; }
    if (announcedRef.current === stageKey) return;
    announcedRef.current = stageKey;
    if (Platform.OS === 'ios' && typeof AccessibilityInfo.announceForAccessibility === 'function') {
      AccessibilityInfo.announceForAccessibility(`${stage.label}${stage.detail ? `, ${stage.detail}` : ''}`);
    }
  }, [stage, stageKey]);

  if (!stage) return null;

  const togglePause = () => {
    if (!chatId) return;
    if (paused) resumeReply(chatId);
    else pauseReply(chatId);
  };

  return (
    <View style={[styles.wrap, { backgroundColor: colors.background, borderTopColor: colors.border }]} testID="chat-status-strip">
      <View style={styles.row} testID="chat-status-row">
        {paused
          ? <Icon name="pause" size={14} color={colors.textMuted} />
          : <ActivityIndicator size="small" color={colors.primary} testID="chat-status-spinner" />}
        <Text
          testID="chat-status-text"
          accessibilityLiveRegion="polite"
          accessibilityRole="text"
          numberOfLines={1}
          style={[styles.label, { color: colors.text }]}
        >{stage.label}</Text>
        {!!stage.detail && (
          <Text testID="chat-status-detail" numberOfLines={1} style={[styles.detail, { color: colors.textSecondary }]}>{stage.detail}</Text>
        )}
        {stage.canPause && chatId && (
          <TouchableOpacity
            onPress={togglePause}
            accessibilityRole="button"
            accessibilityLabel={paused ? 'Resume reply' : 'Pause reply'}
            testID={paused ? 'reply-resume' : 'reply-pause'}
            style={[styles.pauseButton, { borderColor: colors.border, backgroundColor: colors.surface }]}
          >
            <Icon name={paused ? 'play' : 'pause'} size={13} color={colors.primary} />
            <Text style={[styles.pauseText, { color: colors.primary }]}>{paused ? 'Resume' : 'Pause'}</Text>
          </TouchableOpacity>
        )}
        {!!details && (
          <TouchableOpacity
            onPress={() => setExpanded((open) => !open)}
            accessibilityRole="button"
            accessibilityLabel={expanded ? 'Hide status details' : 'Show status details'}
            accessibilityState={{ expanded }}
            testID="chat-status-details-toggle"
            style={styles.detailsButton}
          >
            <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textMuted} />
          </TouchableOpacity>
        )}
      </View>
      {expanded && !!details && <View style={styles.details} testID="chat-status-details">{details}</View>}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { flexShrink: 0, borderTopWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingHorizontal: SPACING.md, minHeight: SIZES.touchTarget },
  label: { ...TYPOGRAPHY.bodySmall, flexShrink: 1 },
  detail: { ...TYPOGRAPHY.meta, flexShrink: 1, flex: 1, minWidth: 0 },
  pauseButton: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderRadius: 16, paddingHorizontal: SPACING.sm, minHeight: SIZES.touchTarget },
  pauseText: { ...TYPOGRAPHY.meta },
  detailsButton: { width: 36, height: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center' },
  details: { paddingBottom: SPACING.xs },
});

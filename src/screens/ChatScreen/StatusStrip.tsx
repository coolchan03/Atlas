/**
 * One compact status line above the composer (CHAT-02): activity glyph and the real current stage on
 * one line. Details open only on request. The stage text is the single live region. Stop is the only
 * control while writing, in the send position of the composer; Resume shows only if the reply was
 * paused from the Work center.
 */
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../theme';
import { SIZES } from '../../design/tokens';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { useLiveProgress } from '../../services/progress/liveProgress';
import { resumeReply, useReplyControl } from '../../workcenter/replyControl';
import { useReplyProgress } from '../../services/progress/replyProgress';
import { liveStageText, selectChatStage, type ChatStageInput } from './statusStrip';

export interface ChatStatusStripProps extends Omit<ChatStageInput, 'paused' | 'replyTokens' | 'writingFile' | 'liveRunning' | 'livePhase' | 'liveDetail' | 'liveStepText' | 'liveStepDetail'> {
  chatId?: string | null;
  /** Expanded details (live steps, image preview, timing). Mounted only after the person opens them. */
  details?: React.ReactNode;
}

/** Seconds since this run started, so a long wait visibly moves. */
function useElapsed(running: boolean, chatId?: string | null): number {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    setSeconds(0);
    if (!running) return undefined;
    const startedAt = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [running, chatId]);
  return seconds;
}

const formatElapsed = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export const ChatStatusStrip: React.FC<ChatStatusStripProps> = (props) => {
  const { chatId, details, ...stageProps } = props;
  const { colors } = useTheme();
  const run = useLiveProgress((s) => (chatId ? s.runs[chatId] : undefined));
  const paused = useReplyControl((s) => (chatId ? !!s.paused[chatId] : false));
  const [expanded, setExpanded] = useState(false);
  const replyTokens = useReplyProgress((s) => s.tokens);
  const writingFile = useReplyProgress((s) => s.file);
  const stage = selectChatStage({ ...stageProps, ...liveStageText(run), paused, replyTokens, writingFile });
  const elapsed = useElapsed(!!stage && !paused, chatId);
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
      AccessibilityInfo.announceForAccessibility(stage.detail ? `${stage.label}, ${stage.detail}` : stage.label);
    }
  }, [stage, stageKey]);

  if (!stage) return null;

  const resume = () => {
    if (chatId) resumeReply(chatId);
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
        {!paused && elapsed > 0 && (
          <Text testID="chat-status-elapsed" style={[styles.elapsed, { color: colors.textMuted }]}>{formatElapsed(elapsed)}</Text>
        )}
        {paused && chatId && (
          <TouchableOpacity
            onPress={resume}
            accessibilityRole="button"
            accessibilityLabel="Resume reply"
            testID="reply-resume"
            style={[styles.pauseButton, { borderColor: colors.border, backgroundColor: colors.surface }]}
          >
            <Icon name="play" size={13} color={colors.primary} />
            <Text style={[styles.pauseText, { color: colors.primary }]}>Resume</Text>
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
  pauseButton: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, borderWidth: 1, borderRadius: 16, paddingHorizontal: SPACING.sm, minHeight: SIZES.touchTarget },
  pauseText: { ...TYPOGRAPHY.meta },
  elapsed: { ...TYPOGRAPHY.meta, marginLeft: 'auto' },
  detailsButton: { width: SIZES.touchTarget, height: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center' },
  details: { paddingBottom: SPACING.xs },
});

import type { ThemeColors, ThemeShadows } from '../../theme';
import { TYPOGRAPHY, SPACING, FONTS , FONT_SIZE } from '../../constants';
import { scrim } from '../../design/hues';

const createBubbleStyles = (colors: ThemeColors) => ({
  container: {
    marginVertical: 3,
    paddingHorizontal: 12,
  },
  // 6–10dp between groups: 3 + 7 at the start of a group, 3 + 3 inside one.
  groupStart: { marginTop: 7 },
  groupEnd: { marginBottom: 3 },
  groupHeader: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 5, marginBottom: 2, paddingHorizontal: 2 },
  groupSender: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  groupDot: { ...TYPOGRAPHY.meta, color: colors.textMuted },
  groupTime: { ...TYPOGRAPHY.metaSmall, color: colors.textMuted },
  userContainer: {
    alignItems: 'flex-end' as const,
  },
  assistantContainer: {
    alignItems: 'flex-start' as const,
  },
  systemInfoContainer: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    alignItems: 'center' as const,
  },
  systemInfoText: {
    ...TYPOGRAPHY.meta,
    color: colors.textMuted,
    textAlign: 'center' as const,
  },
  // A tool-call reply's content column — matches the assistant bubble width (85%) + left alignment
  // so the thinking box, pre-text, and tool cards line up with every other AI message.
  toolCallReplyContent: {
    width: '85%' as const,
    alignSelf: 'flex-start' as const,
  },
  toolCallPreText: {
    alignSelf: 'flex-start' as const,
    paddingBottom: 6,
    width: '100%' as any,
  },
  toolStatusRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    paddingVertical: 2,
  },
  toolStatusText: {
    fontSize: FONT_SIZE.small,
    fontFamily: FONTS.mono,
    color: colors.textMuted,
    flex: 1,
  },
  toolDetailContainer: {
    marginTop: 6,
    paddingTop: 6,
    paddingHorizontal: 4,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    alignSelf: 'stretch' as const,
    width: '100%' as const,
    overflow: 'hidden' as const,
  },
  toolDetailText: {
    fontSize: FONT_SIZE.caption,
    fontFamily: FONTS.mono,
    color: colors.textSecondary,
    lineHeight: 16,
  },
  bubble: {
    maxWidth: '85%' as const,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  bubbleWithAttachments: {
    paddingHorizontal: 8,
    paddingTop: 8,
    paddingBottom: 12,
  },
  userBubble: {
    backgroundColor: colors.primary,
    borderBottomRightRadius: 4,
  },
  // Clean layout (like ChatGPT and Claude): the reply is plain text across the page, your own message keeps a
  // rounded bubble, and the gaps between messages are smaller.
  lookLabel: {
    fontWeight: '400' as const,
    marginBottom: 2,
    color: colors.primary,
  },
  cleanContainer: {
    marginVertical: 3,
    paddingHorizontal: 12,
  },
  cleanAssistantBubble: {
    backgroundColor: 'transparent' as const,
    paddingHorizontal: 0,
    paddingVertical: 2,
    maxWidth: '100%' as const,
    minWidth: undefined,
    width: '100%' as const,
  },
  cleanUserBubble: {
    maxWidth: '85%' as const,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  // No minimum width: a short reply hugs its text.
  assistantBubble: {
    backgroundColor: colors.surface,
    borderBottomLeftRadius: 4,
  },
  attachmentsContainer: {
    // Stack attachments vertically (voice note on top, image below) instead of side-by-side —
    // a voice-note + image message rendered in a row looked broken (device 2026-07-14).
    flexDirection: 'column' as const,
    gap: 4,
    marginBottom: 8,
  },
  attachmentWrapper: {
    borderRadius: 12,
    overflow: 'hidden' as const,
  },
  documentBadge: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  audioBadge: {
    flexDirection: 'column' as const,
    gap: SPACING.xs,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: 8,
    maxWidth: 260,
  },
  audioBadgeHeader: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: SPACING.xs,
  },
  audioTranscription: {
    ...TYPOGRAPHY.bodySmall,
  },
  documentBadgeUser: {
    backgroundColor: scrim(0.15),
  },
  documentBadgeAssistant: {
    backgroundColor: colors.surfaceLight,
  },
  documentBadgeText: {
    fontSize: FONT_SIZE.small,
    fontFamily: FONTS.mono,
    fontWeight: '400' as const,
    maxWidth: 140,
  },
  documentBadgeTextUser: {
    color: colors.background,
  },
  documentBadgeTextAssistant: {
    color: colors.text,
  },
  documentBadgeSize: {
    fontSize: FONT_SIZE.tiny,
    fontFamily: FONTS.mono,
  },
  documentBadgeSizeUser: {
    color: scrim(0.4),
  },
  documentBadgeSizeAssistant: {
    color: colors.textMuted,
  },
  attachmentImage: {
    width: 140,
    height: 140,
    borderRadius: 12,
  },
});

const createThinkingStyles = (colors: ThemeColors) => ({
  text: {
    ...TYPOGRAPHY.body,
    lineHeight: 20,
    paddingHorizontal: 0,
  },
  userText: {
    color: colors.background,
    fontWeight: '400' as const,
  },
  assistantText: {
    color: colors.text,
    fontWeight: '400' as const,
  },
  cursor: {
    color: colors.primary,
    fontWeight: '300' as const,
  },
  thinkingContainer: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    paddingVertical: 4,
  },
  thinkingDots: {
    flexDirection: 'row' as const,
    marginRight: 8,
  },
  thinkingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primary,
    marginHorizontal: 2,
  },
  thinkingText: {
    ...TYPOGRAPHY.body,
    color: colors.textSecondary,
    fontStyle: 'italic' as const,
  },
  thinkingBlock: {
    backgroundColor: colors.surfaceLight,
    borderRadius: 8,
    marginBottom: 8,
    overflow: 'hidden' as const,
    width: '100%' as const,
  },
  /** Full-width ThinkingBlock when rendered outside a message bubble (e.g. ToolCallWithThinking).
   *  Uses alignSelf:'stretch' (NOT a percentage width) because the parent systemInfoContainer
   *  centers its children (alignItems:'center'); a percentage width + alignSelf there fails to
   *  resolve on iOS and the COLLAPSED block falls back to content width — a tiny square with no
   *  visible preview. Stretch fills the parent width in both collapsed and expanded states. */
  thinkingBlockWrapper: {
    alignSelf: 'stretch' as const,
  },
  thinkingHeader: {
    flexDirection: 'row' as const,
    alignItems: 'flex-start' as const,
    padding: 8,
    gap: 6,
  },
  thinkingHeaderIconBox: {
    width: 20,
    height: 20,
    borderRadius: 4,
    backgroundColor: `${colors.primary}30`,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  thinkingHeaderIconText: {
    ...TYPOGRAPHY.label,
    fontWeight: '400' as const,
    color: colors.primary,
  },
  thinkingHeaderTextContainer: {
    flex: 1,
    marginRight: SPACING.xs,
  },
  thinkingHeaderText: {
    ...TYPOGRAPHY.bodySmall,
    color: colors.textMuted,
    fontWeight: '400' as const,
  },
  thinkingPreview: {
    ...TYPOGRAPHY.bodySmall,
    color: colors.text,
    marginTop: 6,
    lineHeight: 18,
    opacity: 0.8,
  },
  thinkingToggle: {
    ...TYPOGRAPHY.meta,
    color: colors.textMuted,
  },
  thinkingBlockText: {
    ...TYPOGRAPHY.h3,
    color: colors.textSecondary,
    lineHeight: 18,
    padding: SPACING.sm,
    paddingTop: 0,
    fontStyle: 'italic' as const,
  },
  thinkingBlockContent: {
    padding: SPACING.sm,
    paddingTop: 0,
  },
  streamingThinkingHint: {
    marginTop: 8,
  },
  metaRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    marginTop: 2,
    marginHorizontal: 0,
    gap: 8,
    minHeight: 32,
  },
  timestamp: {
    ...TYPOGRAPHY.meta,
    color: colors.textMuted,
  },
  generationTime: {
    ...TYPOGRAPHY.meta,
    fontWeight: '400' as const,
    color: colors.primary,
  },
  actionHint: {
    minWidth: 40,
    minHeight: 40,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: 4,
  },
  actionHintText: {
    ...TYPOGRAPHY.bodySmall,
    color: colors.textMuted,
    letterSpacing: 1,
  },
  generationMetaRow: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    alignItems: 'center' as const,
    marginTop: 2,
    marginHorizontal: 8,
    gap: 3,
  },
  generationMetaText: {
    ...TYPOGRAPHY.meta,
    color: colors.textMuted,
    flexShrink: 1,
  },
  generationMetaSep: {
    ...TYPOGRAPHY.meta,
    color: colors.textMuted,
    opacity: 0.5,
  },
});

const createActionStyles = (colors: ThemeColors) => ({
  actionSheetScroll: {
    flexShrink: 1,
  },
  actionSheetContent: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.xl,
  },
  actionSheetItem: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.sm,
    gap: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  actionSheetText: {
    ...TYPOGRAPHY.body,
    color: colors.text,
  },
  actionSheetBlock: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  actionSheetCopyRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.sm,
    gap: SPACING.md,
  },
  actionSheetSubRow: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: SPACING.sm,
    paddingLeft: SPACING.sm,
    paddingBottom: SPACING.sm,
  },
  actionSheetSubItem: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    paddingHorizontal: SPACING.md,
    minHeight: 32,
    justifyContent: 'center' as const,
  },
  actionSheetSubText: {
    ...TYPOGRAPHY.meta,
    color: colors.primary,
  },
  actionSheetGroupLabel: {
    ...TYPOGRAPHY.meta,
    color: colors.textMuted,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.xs,
    paddingHorizontal: SPACING.sm,
  },
  actionSheetTrailing: {
    marginLeft: 'auto' as const,
  },
  selectTextContent: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.xl,
  },
  selectTextHint: {
    ...TYPOGRAPHY.meta,
    color: colors.textMuted,
    marginBottom: SPACING.sm,
  },
  selectTextScroll: {
    maxHeight: 360,
    backgroundColor: colors.surface,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.border,
    padding: SPACING.md,
  },
  selectTextBody: {
    ...TYPOGRAPHY.body,
    fontFamily: FONTS.mono,
    color: colors.text,
  },
});

export const createStyles = (colors: ThemeColors, _shadows: ThemeShadows) => ({
  ...createBubbleStyles(colors),
  ...createThinkingStyles(colors),
  ...createActionStyles(colors),
});

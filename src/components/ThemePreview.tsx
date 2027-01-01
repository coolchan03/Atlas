/**
 * A small live sample of the current look: the top bar, one message each way and a card with a button.
 * It reads the theme like every other screen, so it changes the moment a colour, font, shape, chat style,
 * density or effect does.
 */
import React from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { useTheme, type ThemeShadows } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { radius } from '../design/tokens';
import { AtlantisMark } from '../design/AtlantisMark';
import { CHAT_LAYOUTS, FONT_CHOICES, type Appearance } from '../theme/appearance';
import { isMessageLook, lookBackground, messageLookStyle, type MessageLook, type MessageLookStyle } from '../theme/messageLooks';
import { decorationEnabled } from '../theme/polish';
import { textAppearanceFor } from '../theme/globalText';

type ShadowStyle = ThemeShadows['small'];
type PreviewColors = ReturnType<typeof useTheme>['colors'];
type PreviewStyle = React.ComponentProps<typeof View>['style'];

const densityFor = (appearance: Appearance): number => {
  const density = appearance.density
    ?? (appearance.layoutMode === 'compact' ? 'compact' : appearance.layoutMode === 'simple' ? 'spacious' : 'comfortable');
  return density === 'compact' ? 0.8 : density === 'spacious' ? 1.15 : 1;
};

/** The app's global Text wrapper already applies the chosen text size. When it is not installed (tests
 * and plain renders), scale the sample text here so the preview still shows the choice. */
const textScaleFor = (appearance: Appearance): number => {
  const usesGlobalText = (Text as unknown as { __atlasText?: boolean }).__atlasText === true;
  return usesGlobalText ? 1 : textAppearanceFor(appearance).scale;
};

const cardShadowFor = (theme: ReturnType<typeof useTheme>): ShadowStyle | undefined => {
  if (!theme.effects) return undefined;
  if (theme.shape.shadow === 'glow') return theme.shadows.glow;
  if (theme.shape.shadow === 'soft') return theme.shadows.medium;
  return undefined;
};

interface PreviewLook {
  messageLook: MessageLook | null;
  bubbles: boolean;
  lookUser?: MessageLookStyle;
  lookReply?: MessageLookStyle;
}

const previewLookFor = (appearance: Appearance, isDark: boolean): PreviewLook => {
  const layout = appearance.chatLayout ?? 'clean';
  const info = CHAT_LAYOUTS.find((l) => l.id === layout);
  const messageLook = isMessageLook(layout) ? layout : null;
  const lookUser = messageLook ? messageLookStyle(messageLook, true, isDark) : undefined;
  const lookReply = messageLook ? messageLookStyle(messageLook, false, isDark) : undefined;
  return { messageLook, bubbles: info?.id === 'bubbles', ...(lookUser ? { lookUser } : {}), ...(lookReply ? { lookReply } : {}) };
};

interface PreviewBubbleStyles {
  user: PreviewStyle;
  reply: PreviewStyle;
  userTextColor: string;
  replyTextColor: string;
  background: string;
}

interface BubbleStyleInput {
  look: PreviewLook;
  colors: PreviewColors;
  isDark: boolean;
  bubbleRadius: number;
  lineWidth: number;
  padH: number;
  padV: number;
}

const bubbleStylesFor = ({ look, colors, isDark, bubbleRadius, lineWidth, padH, padV }: BubbleStyleInput): PreviewBubbleStyles => {
  const background = look.messageLook ? lookBackground(look.messageLook, isDark) : colors.background;
  const pad = { paddingHorizontal: padH, paddingVertical: padV };
  if (look.lookUser && look.lookReply) {
    const userBubble = [styles.bubble, look.lookUser.bubble as ViewStyle, pad];
    const replyBubble = [styles.bubble, styles.replyStart, look.lookReply.bubble as ViewStyle, pad];
    return { user: userBubble, reply: replyBubble, userTextColor: look.lookUser.textColor, replyTextColor: look.lookReply.textColor, background };
  }
  const user = [styles.bubble, { ...pad, backgroundColor: colors.primary, borderRadius: bubbleRadius }];
  if (look.bubbles) {
    const reply = [styles.bubble, styles.replyStart, { ...pad, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: lineWidth, borderRadius: bubbleRadius }];
    return { user, reply, userTextColor: colors.onPrimary, replyTextColor: colors.text, background };
  }
  return { user, reply: styles.replyPlain, userTextColor: colors.onPrimary, replyTextColor: colors.text, background };
};

export const ThemePreview: React.FC<{ appearance: Appearance }> = ({ appearance }) => {
  const theme = useTheme();
  const { colors, shape, isDark } = theme;
  const font = FONT_CHOICES.find((f) => f.id === (appearance.font ?? 'atlas')) ?? FONT_CHOICES[0];
  const look = previewLookFor(appearance, isDark);
  const textScale = textScaleFor(appearance);
  const sized = (base: number) => Math.round(base * textScale);
  const density = densityFor(appearance);
  const space = (amount: number) => Math.round(amount * density);
  const lineWidth = Math.max(StyleSheet.hairlineWidth, shape.minBorder);
  const cardRadius = radius('lg', shape.radius);
  const bubbleRadius = radius('lg', shape.radius);
  const buttonRadius = shape.pill ? radius('pill') : radius('md', shape.radius);
  const cardShadow = cardShadowFor(theme);
  const decorations = decorationEnabled(appearance);
  const bubbles = bubbleStylesFor({ look, colors, isDark, bubbleRadius, lineWidth, padH: space(SPACING.md), padV: space(SPACING.xs) });
  const labelStyle = [styles.rowLabel, { color: colors.textSecondary, fontFamily: font.body, fontSize: sized(TYPOGRAPHY.label.fontSize) }];

  return (
    <View testID="theme-preview" accessibilityLabel="Preview of the current look" style={[styles.frame, { backgroundColor: bubbles.background, borderColor: colors.border, borderWidth: lineWidth, borderRadius: cardRadius }]}>
      <View testID="theme-preview-bar" style={[styles.bar, { backgroundColor: colors.surface, borderBottomColor: colors.border, borderBottomWidth: lineWidth, gap: space(SPACING.sm), paddingHorizontal: space(SPACING.md), paddingVertical: space(SPACING.sm) }]}>
        <AtlantisMark size={18} color={colors.text} accessibilityLabel="" />
        <Text testID="theme-preview-bar-title" style={[styles.barTitle, { color: colors.text, fontFamily: font.heading, fontSize: sized(TYPOGRAPHY.h3.fontSize) }]}>Atlantis</Text>
      </View>
      <View testID="theme-preview-body" style={[styles.body, { gap: space(SPACING.sm), padding: space(SPACING.md) }]}>
        {look.lookUser?.label ? <Text testID="theme-preview-user-label" style={labelStyle}>{look.lookUser.label}</Text> : null}
        <View testID="theme-preview-user" style={bubbles.user}>
          <Text testID="theme-preview-user-text" style={[styles.text, { color: bubbles.userTextColor, fontFamily: font.body, fontSize: sized(TYPOGRAPHY.body.fontSize) }]}>What is on my plate today?</Text>
        </View>
        {look.lookReply?.label ? <Text testID="theme-preview-reply-label" style={labelStyle}>{look.lookReply.label}</Text> : null}
        <View testID="theme-preview-reply" style={bubbles.reply}>
          <Text testID="theme-preview-reply-text" style={[styles.text, { color: bubbles.replyTextColor, fontFamily: font.body, fontSize: sized(TYPOGRAPHY.body.fontSize) }]}>Two things: the library renewal and a call at 3.</Text>
        </View>
        <View testID="theme-preview-card" style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: lineWidth, borderRadius: cardRadius, gap: space(SPACING.xs), padding: space(SPACING.md) }, cardShadow]}>
          <View style={[styles.cardTitleRow, { gap: space(SPACING.xs) }]}>
            {decorations ? <View testID="theme-preview-decoration" accessible={false} pointerEvents="none" style={[styles.decoration, { backgroundColor: colors.primary, borderRadius: radius('pill') }]} /> : null}
            <Text testID="theme-preview-card-title" style={[styles.cardTitle, { color: colors.text, fontFamily: font.heading, fontSize: sized(TYPOGRAPHY.h3.fontSize) }]}>Project notes</Text>
          </View>
          <Text testID="theme-preview-card-meta" style={[styles.meta, { color: colors.textSecondary, fontFamily: font.body, fontSize: sized(TYPOGRAPHY.bodySmall.fontSize) }]}>Updated today</Text>
          <View testID="theme-preview-button" style={[styles.button, { borderColor: colors.primary, borderWidth: Math.max(1, shape.minBorder), borderRadius: buttonRadius, marginTop: space(SPACING.xs), paddingHorizontal: space(SPACING.md), paddingVertical: space(SPACING.xs) }]}>
            <Text testID="theme-preview-button-text" style={[styles.meta, { color: colors.primary, fontFamily: font.body, fontSize: sized(TYPOGRAPHY.bodySmall.fontSize) }]}>Open</Text>
          </View>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  frame: { overflow: 'hidden', marginVertical: SPACING.sm },
  bar: { flexDirection: 'row', alignItems: 'center' },
  barTitle: { ...TYPOGRAPHY.h3 },
  body: {},
  rowLabel: { ...TYPOGRAPHY.label },
  bubble: { maxWidth: '85%', alignSelf: 'flex-end' },
  replyStart: { alignSelf: 'flex-start' },
  replyPlain: { alignSelf: 'flex-start', maxWidth: '100%' },
  text: { ...TYPOGRAPHY.body },
  card: {},
  cardTitleRow: { flexDirection: 'row', alignItems: 'center' },
  cardTitle: { ...TYPOGRAPHY.h3 },
  decoration: { width: SPACING.sm, height: SPACING.sm },
  meta: { ...TYPOGRAPHY.bodySmall },
  button: { alignSelf: 'flex-start' },
});

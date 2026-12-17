/**
 * A small live sample of the current look: the top bar, one message each way and a card with a button.
 * It reads the theme like every other screen, so it changes the moment a colour, font, shape, chat style or effect does.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { AtlantisMark } from '../design/AtlantisMark';
import { CHAT_LAYOUTS, FONT_CHOICES, type Appearance } from '../theme/appearance';

export const ThemePreview: React.FC<{ appearance: Appearance }> = ({ appearance }) => {
  const { colors, shadows } = useTheme();
  const font = FONT_CHOICES.find((f) => f.id === (appearance.font ?? 'atlas'));
  const chat = CHAT_LAYOUTS.find((l) => l.id === (appearance.chatLayout ?? 'clean'));
  const bubbles = chat?.id !== 'clean';
  const body = { fontFamily: font?.body, color: colors.text };
  return (
    <View testID="theme-preview" accessibilityLabel="Preview of the current look" style={[styles.frame, { backgroundColor: colors.background, borderColor: colors.border }]}>
      <View style={[styles.bar, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <AtlantisMark size={18} color={colors.text} accessibilityLabel="" />
        <Text style={[styles.barTitle, { color: colors.text, fontFamily: font?.heading }]}>Atlantis</Text>
      </View>
      <View style={styles.body}>
        <View style={[styles.mine, { backgroundColor: colors.primary }]}>
          <Text style={[styles.text, { fontFamily: font?.body, color: colors.background }]}>What is on my plate today?</Text>
        </View>
        <View style={[styles.theirs, bubbles && { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: StyleSheet.hairlineWidth }]}>
          <Text style={[styles.text, body]}>Two things: the library renewal and a call at 3.</Text>
        </View>
        <View style={[styles.card, shadows.small, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text, fontFamily: font?.heading }]}>Project notes</Text>
          <Text style={[styles.meta, { color: colors.textSecondary, fontFamily: font?.body }]}>Updated today</Text>
          <View style={[styles.button, { backgroundColor: colors.primary }]}>
            <Text style={[styles.meta, { color: colors.background }]}>Open</Text>
          </View>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  frame: { borderWidth: 1, borderRadius: 12, overflow: 'hidden', marginVertical: SPACING.sm },
  bar: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  barTitle: { ...TYPOGRAPHY.h3 },
  body: { padding: SPACING.md, gap: SPACING.sm },
  mine: { alignSelf: 'flex-end', maxWidth: '80%', borderRadius: 14, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs },
  theirs: { alignSelf: 'flex-start', maxWidth: '85%', borderRadius: 14, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs },
  text: { ...TYPOGRAPHY.body },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, padding: SPACING.md, gap: SPACING.xs },
  cardTitle: { ...TYPOGRAPHY.h3 },
  meta: { ...TYPOGRAPHY.bodySmall },
  button: { alignSelf: 'flex-start', borderRadius: 8, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, marginTop: SPACING.xs },
});

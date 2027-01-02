import React, { useEffect } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { highlightOnPage, useFindOnPage } from '../search/findOnPage';

const SHOW_FOR_MS = 8000;

/** After a setting is opened from search: says which setting to look for, and on Windows scrolls to it and outlines it. */
export const FindOnPageBar: React.FC = () => {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const text = useFindOnPage((s) => s.text);
  const at = useFindOnPage((s) => s.at);
  useEffect(() => {
    if (!text) return undefined;
    // The screen may still be opening, so look a few times.
    const tries = [150, 500, 1200].map((ms) => setTimeout(() => highlightOnPage(text), ms));
    const hide = setTimeout(() => useFindOnPage.getState().clear(), SHOW_FOR_MS);
    return () => { tries.forEach(clearTimeout); clearTimeout(hide); };
  }, [text, at]);
  if (!text) return null;
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { top: insets.top + SPACING.sm }]}>
      <View style={[styles.bar, { backgroundColor: colors.surface, borderColor: colors.primary }]} testID="find-on-page" accessibilityLiveRegion="polite">
        <Text style={[styles.text, { color: colors.text }]} numberOfLines={2}>Look for: {text}</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close find on page" onPress={() => useFindOnPage.getState().clear()} testID="find-on-page-close" hitSlop={4} style={styles.close}>
          <Text style={{ color: colors.primary }}>Close</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  bar: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, borderWidth: 1, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, maxWidth: 520 },
  text: { ...TYPOGRAPHY.body, flexShrink: 1 },
  close: { minHeight: 48, minWidth: 48, justifyContent: 'center', alignItems: 'center' },
});

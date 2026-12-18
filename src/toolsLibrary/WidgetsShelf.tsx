/**
 * The Widgets group at the top of the Tools library: make a new widget, open the home-screen widget designer, start from a
 * starter widget, or open one of your saved designs. Shown while browsing, so no widget sits behind the search box.
 */
import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SIZES, SPACING, TYPOGRAPHY, radius } from '../design/tokens';
import { go } from '../shell/destinations';
import { CANVAS_PRESETS } from '../widgets/canvas/canvasPresets';
import { useCanvasLibrary } from '../widgets/canvas/canvasLibrary';
import type { CanvasStart } from '../widgets/canvas/canvasStart';
import { isScreenShown } from '../platform/featureSupport';

export const openWidgetMaker = (start?: CanvasStart): void => go('CanvasWidget', start ? { start } : undefined);

export const WidgetsShelf: React.FC = () => {
  const { colors, shape } = useTheme();
  const saved = useCanvasLibrary((s) => s.saved);
  const card = [styles.card, { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius('lg', shape.radius) }];
  const cards = [
    ...saved.map((s) => ({ key: `saved:${s.name}` as CanvasStart, title: s.name, about: 'Your saved design' })),
    ...CANVAS_PRESETS.map((p) => ({ key: `preset:${p.id}` as CanvasStart, title: p.name, about: 'Starter widget' })),
  ];
  // Home-screen widgets are an Android feature: a build that hides the maker and the designer hides this shelf too (row 20).
  if (!isScreenShown('CanvasWidget') && !isScreenShown('WidgetDesigner')) return null;
  return (
    <View testID="tools-widgets" style={styles.group}>
      <Text style={[styles.heading, { color: colors.textSecondary }]} accessibilityRole="header">Widgets</Text>
      <View style={styles.actions}>
        {isScreenShown('CanvasWidget') && (
        <TouchableOpacity testID="widgets-create" accessibilityRole="button" accessibilityLabel="Create a widget" onPress={() => openWidgetMaker('blank')}
          style={[styles.primary, { backgroundColor: colors.primary, borderRadius: radius('md', shape.radius) }]}>
          <Icon name="plus" size={SIZES.icon.sm} color={colors.background} />
          <Text style={[styles.primaryText, { color: colors.background }]}>Create a widget</Text>
        </TouchableOpacity>
        )}
        {isScreenShown('WidgetDesigner') && (
        <TouchableOpacity testID="widgets-designer" accessibilityRole="button" onPress={() => go('WidgetDesigner')}
          style={[styles.secondary, { borderColor: colors.primary, borderRadius: radius('md', shape.radius) }]}>
          <Icon name="layout" size={SIZES.icon.sm} color={colors.primary} />
          <Text style={[styles.primaryText, { color: colors.primary }]}>Home-screen widget</Text>
        </TouchableOpacity>
        )}
      </View>
      {isScreenShown('CanvasWidget') && (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {cards.map((c) => (
          <TouchableOpacity key={c.key} testID={`widgets-open-${c.key}`} accessibilityRole="button" accessibilityLabel={`Open ${c.title}`}
            onPress={() => openWidgetMaker(c.key)} style={card}>
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>{c.title}</Text>
            <Text style={[styles.about, { color: colors.textMuted }]}>{c.about}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  group: { gap: SPACING.sm },
  heading: { ...TYPOGRAPHY.meta, textTransform: 'uppercase' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  primary: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, minHeight: SIZES.touchTarget, paddingHorizontal: SPACING.md },
  secondary: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, minHeight: SIZES.touchTarget, paddingHorizontal: SPACING.md, borderWidth: 1 },
  primaryText: { ...TYPOGRAPHY.label },
  row: { gap: SPACING.sm },
  card: { width: 160, padding: SPACING.md, borderWidth: 1, gap: SPACING.xs },
  title: { ...TYPOGRAPHY.label },
  about: { ...TYPOGRAPHY.bodySmall },
});

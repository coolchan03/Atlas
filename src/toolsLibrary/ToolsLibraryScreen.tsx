/**
 * Tools library (addendum part 3): every tool, app, agent tool, skill and agent in one place, without starting a chat.
 * Search, favorites, recently used and categories; tools and apps can be pinned to Home, or to a project when opened
 * from one (route param pinTo: 'project:<id>'). The same screen serves the phone, tablet and Windows shells.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { usePageTopEdges } from '../phone/phoneTopBar';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useTheme } from '../theme';
import { SIZES, SPACING, TYPOGRAPHY, radius, widthClassFor } from '../design/tokens';
import { ScreenHeader } from '../components/ScreenHeader';
import { TOOL_CATEGORIES } from '../widgets/host/types';
import { pinnedIn, useWidgetInstances } from '../widgets/host/instances';
import { KIND_FILTERS, filterCatalog, groupByCategory, pickByIds, type LibraryItem, type LibraryKind } from './catalog';
import { ToolRow } from './ToolRow';
import { WidgetsShelf } from './WidgetsShelf';
import { openLibraryItem, togglePin, useToolsLibrary } from './useToolsLibrary';

const KIND_NOTES: Partial<Record<LibraryKind, string>> = {
  background: 'Agents use these inside chats. You switch them on or off in Tools settings; tap one to go there.',
  skill: 'Step-by-step instructions an agent follows when a chat needs them. Tap one to manage skills.',
  agent: 'Someone to talk to, each with its own tools. Tap one to open the agent directory.',
};

export const ToolsLibraryScreen: React.FC = () => {
  const pageEdges = usePageTopEdges();
  const { colors, shape } = useTheme();
  const navigation = useNavigation<any>();
  const params = (useRoute().params ?? {}) as { pinTo?: string; projectName?: string };
  const place = params.pinTo ?? 'home';
  const pinLabel = place === 'home' ? 'Pin to Home' : `Pin to ${params.projectName ?? 'this project'}`;
  const { width } = useWindowDimensions();
  const columns = { compact: 1, medium: 2, expanded: 2, large: 3, extraLarge: 3 }[widthClassFor(width)];
  const { items, favorites, recent, instances } = useToolsLibrary();
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<LibraryKind | 'all'>('all');
  const pinnedHere = useMemo(() => new Set(pinnedIn(instances, place).map((i) => i.widgetId)), [instances, place]);
  const shown = filterCatalog(items, { query, kind });
  const browsing = !query.trim() && (kind === 'all');
  const placeName = place === 'home' ? 'Home' : params.projectName ?? 'this project';
  // Pinning puts the tool on another page, so say where it went; the bookmark's colour alone was easy to miss.
  const [pinNote, setPinNote] = useState('');
  useEffect(() => {
    if (!pinNote) return undefined;
    AccessibilityInfo.announceForAccessibility?.(pinNote);
    const timer = setTimeout(() => setPinNote(''), 4000);
    return () => clearTimeout(timer);
  }, [pinNote]);
  const pin = (item: LibraryItem) => {
    const pinned = togglePin(item.id, place);
    setPinNote(pinned ? `${item.title} is pinned to ${placeName}.` : `${item.title} is no longer pinned to ${placeName}.`);
  };

  const row = (item: LibraryItem) => (
    <View key={item.id} style={{ width: `${100 / columns}%` }}>
      <View style={styles.cell}>
        <ToolRow item={item} favorite={favorites.includes(item.id)} pinned={pinnedHere.has(item.id)} pinLabel={pinLabel}
          onOpen={() => openLibraryItem(item)} onFavorite={() => useWidgetInstances.getState().toggleFavorite(item.id)}
          onPin={() => pin(item)} />
      </View>
    </View>
  );
  const group = (id: string, title: string, list: LibraryItem[]) => list.length ? (
    <View key={id} testID={id} style={styles.group}>
      <Text style={[styles.heading, { color: colors.textSecondary }]} accessibilityRole="header">{title}</Text>
      <View style={styles.grid}>{list.map(row)}</View>
    </View>
  ) : null;

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={pageEdges}>
      {/* Under the phone top bar, which already says Tools, the page has no second title. */}
      {pageEdges.length || navigation.canGoBack?.() ? <ScreenHeader title="Tools" onBack={navigation.canGoBack?.() ? () => navigation.goBack() : undefined} /> : null}
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" testID="tools-library">
        <TextInput testID="tools-search" value={query} onChangeText={setQuery} placeholder="Search tools, apps, skills and agents"
          placeholderTextColor={colors.textMuted} accessibilityLabel="Search tools"
          style={[styles.search, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius('md', shape.radius) }]} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {KIND_FILTERS.map((k) => {
            const on = kind === k.id;
            return (
              <TouchableOpacity key={k.id} testID={`tools-kind-${k.id}`} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => setKind(k.id)}
                style={[styles.chip, { borderColor: on ? colors.primary : colors.border, borderRadius: radius('pill', shape.radius) }, on && { backgroundColor: colors.surfaceHover }]}>
                <Text style={[styles.chipText, { color: on ? colors.primary : colors.text }]}>{k.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
        {pinNote ? <Text testID="tools-pin-note" accessibilityLiveRegion="polite" style={[styles.pinNote, { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius('md', shape.radius) }]}>{pinNote}</Text> : null}
        {kind !== 'all' && KIND_NOTES[kind] ? <Text style={[styles.note, { color: colors.textSecondary }]}>{KIND_NOTES[kind]}</Text> : null}
        {browsing ? (
          <>
            <WidgetsShelf />
            {group('tools-favorites', 'Favorites', pickByIds(items, favorites))}
            {group('tools-recent', 'Recently used', pickByIds(items, recent).slice(0, 6))}
            {groupByCategory(items, TOOL_CATEGORIES).map((g) => group(`tools-category-${g.id}`, g.label, g.items))}
            <Text style={[styles.note, { color: colors.textMuted }]}>Agent tools, skills and agents are under the filters at the top.</Text>
          </>
        ) : shown.length ? group('tools-results', `${shown.length} found`, shown) : (
          <Text testID="tools-no-match" style={[styles.note, { color: colors.textSecondary }]}>Nothing matches. Try other words, or pick All.</Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.xxl },
  search: { ...TYPOGRAPHY.body, borderWidth: 1, paddingHorizontal: SPACING.md, minHeight: SIZES.touchTarget },
  chips: { gap: SPACING.xs },
  pinNote: { ...TYPOGRAPHY.bodySmall, borderWidth: StyleSheet.hairlineWidth, padding: SPACING.md },
  chip: { borderWidth: 1, paddingHorizontal: SPACING.md, minHeight: SIZES.touchTarget, justifyContent: 'center' },
  chipText: { ...TYPOGRAPHY.label },
  note: { ...TYPOGRAPHY.bodySmall },
  group: { gap: SPACING.xs },
  heading: { ...TYPOGRAPHY.meta, textTransform: 'uppercase' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -SPACING.xs / 2 },
  cell: { padding: SPACING.xs / 2 },
});

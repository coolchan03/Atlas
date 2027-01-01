/**
 * Tools library (addendum part 3): every tool, app, agent tool, skill and agent in one place, without starting a chat.
 * Search, favorites, recently used and categories; a tool can be hidden and brought back under Hidden tools.
 * The same screen serves the phone, tablet and Windows shells.
 */
import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SIZES, SPACING, TYPOGRAPHY, radius, widthClassFor } from '../design/tokens';
import { ScreenHeader } from '../components/ScreenHeader';
import { TOOL_CATEGORIES } from '../widgets/host/types';
import { useWidgetInstances } from '../widgets/host/instances';
import { Fold } from '../components/Fold';
import { KIND_FILTERS, filterCatalog, groupByCategory, isUnusual, isUsable, pickByIds, type LibraryItem, type LibraryFilter } from './catalog';
import { ToolRow } from './ToolRow';
import { WidgetsShelf } from './WidgetsShelf';
import { TOOL_SCREENS, chatWithTool, openLibraryItem, useToolsLibrary } from './useToolsLibrary';
import { useHiddenTools } from './hiddenTools';

const KIND_NOTES: Partial<Record<LibraryFilter, string>> = {
  'mini-app': 'Mini apps and utilities you open and use yourself. Tap one to open it.',
  background: 'Tools the model can use in a chat, such as web search or a calculator. Tap one to use it on its own screen, or to start a chat with it when it has no screen.',
  skill: 'Skills change how the model thinks and writes. They add no new abilities. Tap one to manage skills.',
  agent: 'Someone to talk to, each with its own tools. Tap one to open the agent directory.',
};

export const ToolsLibraryScreen: React.FC<{ phoneTab?: boolean }> = ({ phoneTab = false }) => {
  const { colors, shape } = useTheme();
  const navigation = useNavigation<any>();
  const { width } = useWindowDimensions();
  const columns = { compact: 1, medium: 2, expanded: 2, large: 3, extraLarge: 3 }[widthClassFor(width)];
  const { items, allItems, hidden, favorites, recent } = useToolsLibrary();
  const hideTool = useHiddenTools((s) => s.hide);
  const showTool = useHiddenTools((s) => s.show);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<LibraryFilter>('all');
  const shown = filterCatalog(items, { query, kind });
  const browsing = !query.trim() && (kind === 'all');
  const unusual = items.filter((i) => isUnusual(i) && isUsable(i));
  const hiddenItems = useMemo(() => allItems.filter((i) => hidden.includes(i.id)), [allItems, hidden]);

  const row = (item: LibraryItem, isHidden = false) => (
    <View key={item.id} style={{ width: `${100 / columns}%` }}>
      <View style={styles.cell}>
        <ToolRow item={item} favorite={favorites.includes(item.id)} hidden={isHidden}
          onOpen={() => openLibraryItem(item)} onFavorite={() => useWidgetInstances.getState().toggleFavorite(item.id)}
          onHide={() => (isHidden ? showTool(item.id) : hideTool(item.id))}
          onChat={item.kind === 'background' && TOOL_SCREENS[item.id.replace(/^tool:/, '')] ? () => chatWithTool(item) : undefined} />
      </View>
    </View>
  );
  const group = (id: string, title: string, list: LibraryItem[]) => list.length ? (
    <View key={id} testID={id} style={styles.group}>
      <Text style={[styles.heading, { color: colors.textSecondary }]} accessibilityRole="header">{title}</Text>
      <View style={styles.grid}>{list.map((item) => row(item))}</View>
    </View>
  ) : null;

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={phoneTab ? [] : ['top']}>
      {!phoneTab && <ScreenHeader title="Tools library" onBack={navigation.canGoBack?.() ? () => navigation.goBack() : undefined} />}
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" testID="tools-library">
        <View style={styles.searchWrap}>
          <TextInput testID="tools-search" value={query} onChangeText={setQuery} placeholder="Search tools, apps, skills and agents"
            placeholderTextColor={colors.textMuted} accessibilityLabel="Search tools" returnKeyType="search" autoCorrect={false}
            style={[styles.search, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius('md', shape.radius), paddingRight: SPACING.xxl }]} />
          {!!query && (
            <TouchableOpacity testID="tools-search-clear" accessibilityRole="button" accessibilityLabel="Clear tool search" onPress={() => setQuery('')} style={styles.searchClear}>
              <Icon name="x" size={16} color={colors.textSecondary} />
            </TouchableOpacity>
          )}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {KIND_FILTERS.map((k) => {
            const on = kind === k.id;
            return (
              <TouchableOpacity key={k.id} testID={`tools-kind-${k.id}`} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => setKind(k.id)}
                style={[styles.chip, { borderColor: on ? colors.primary : colors.border, borderRadius: radius('pill', shape.radius) }, on && { backgroundColor: colors.surfaceHover }]} accessibilityLabel={`${k.label} category`}>
                <Text style={[styles.chipText, { color: on ? colors.primary : colors.text }]}>{k.label} {filterCatalog(items, { kind: k.id }).length}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
        {kind !== 'all' && KIND_NOTES[kind] ? <Text style={[styles.note, { color: colors.textSecondary }]}>{KIND_NOTES[kind]}</Text> : null}
        {browsing ? (
          <>
            <WidgetsShelf />
            {group('tools-favorites', 'Favorites', pickByIds(items, favorites))}
            {group('tools-recent', 'Recently used', pickByIds(items, recent).slice(0, 6))}
            {groupByCategory(items, TOOL_CATEGORIES).map((g) => group(`tools-category-${g.id}`, g.label, g.items))}
            {unusual.length ? (
              <Fold title="Unusual tools" testID="tools-unusual">
                <Text style={[styles.note, { color: colors.textSecondary }]}>Knitting and stitching guides, time capsule, journal, people to keep in touch with and drug labels. Kept here, out of the main list.</Text>
                <View style={styles.group}>{group('tools-unusual-list', 'Unusual tools', unusual)}</View>
              </Fold>
            ) : null}
            {hiddenItems.length ? (
              <Fold title={`Hidden tools (${hiddenItems.length})`} testID="tools-hidden">
                <Text style={[styles.note, { color: colors.textSecondary }]}>Tools hidden from the main list. Game sheets and dice stay here unless you show them; the Game Master can still use them in chat. Tap the eye to show a tool again.</Text>
                <View style={styles.group} testID="tools-hidden-list">
                  <View style={styles.grid}>{hiddenItems.map((item) => row(item, true))}</View>
                </View>
              </Fold>
            ) : null}
            <Text style={[styles.note, { color: colors.textMuted }]}>Mini Apps, AI Tools, Skills and Agents are under the filters at the top.</Text>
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
  searchWrap: { position: 'relative' as const },
  search: { ...TYPOGRAPHY.body, borderWidth: 1, paddingHorizontal: SPACING.md, minHeight: SIZES.touchTarget },
  searchClear: { position: 'absolute' as const, right: 0, top: 0, bottom: 0, width: SIZES.touchTarget, alignItems: 'center' as const, justifyContent: 'center' as const },
  chips: { gap: SPACING.xs },
  chip: { borderWidth: 1, paddingHorizontal: SPACING.md, minHeight: SIZES.touchTarget, justifyContent: 'center' },
  chipText: { ...TYPOGRAPHY.label },
  note: { ...TYPOGRAPHY.bodySmall },
  group: { gap: SPACING.xs },
  heading: { ...TYPOGRAPHY.meta, textTransform: 'uppercase' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -SPACING.xs / 2 },
  cell: { padding: SPACING.xs / 2 },
});

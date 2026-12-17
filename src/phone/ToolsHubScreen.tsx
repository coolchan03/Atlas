/**
 * Tools destination: widgets, the offline tools and the tool switches on one page, with search at the top. A tab page, so
 * on a phone the bottom bar stays in place (the switches page it used to open full screen is one row in it).
 */
import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SIZES, SPACING, TYPOGRAPHY, radius } from '../design/tokens';
import { DestinationList } from '../shell/DestinationList';
import { ShellTopBar } from '../shell/ShellTopBar';
import { usePhone } from './usePhone';
import { go } from '../shell/destinations';
import { TOOLS } from '../screens/HomeScreen/HomeToolTiles';
import { shownOnly } from '../platform/featureSupport';
import { startCodingChat } from '../chats/startCodingChat';
import { groupTools, type ToolEntry } from './toolsCatalog';
import { matchPlaces } from './phonePlaces';
import { databaseBrowserAvailable } from '../database/dbClient';
import { listWidgets, presentWidget, useWidgetInstances } from '../widgets/host';

type HubTile = { screen?: string; action?: string; icon: string; title: string; meta: string; id: string; windowsOnly?: boolean };

/**
 * The tool's latest open copy, so a second tap carries on where the person left off (and keeps any unsaved edits)
 * instead of saving another copy. A new one only when none is open.
 */
export function openToolInstance(widgetId: string): string {
  const store = useWidgetInstances.getState();
  const latest = Object.values(store.instances).filter((i) => i.widgetId === widgetId).sort((a, b) => b.openedAt - a.openedAt)[0];
  return store.open(widgetId, latest ? { instanceId: latest.id } : undefined);
}

const open = (e: ToolEntry) => {
  if (e.widgetId) {
    // A host widget, shown where this shell expands widgets (its own screen on a phone).
    const id = openToolInstance(e.widgetId);
    const instance = useWidgetInstances.getState().instances[id];
    if (instance) presentWidget(instance, go);
  } else if (e.action === 'coding-chat') go('Chat', { conversationId: startCodingChat() });
  else if (e.screen) go(e.screen);
};

export const ToolsHubScreen: React.FC = () => {
  const { colors, shape } = useTheme();
  const phone = usePhone();
  const [query, setQuery] = useState('');
  const groups = useMemo(() => {
    const tiles: HubTile[] = [...TOOLS];
    const hosted = listWidgets().filter((w) => !w.unavailable?.());
    return groupTools(shownOnly(tiles, (t) => t.screen).filter((t) => !t.windowsOnly || databaseBrowserAvailable()), hosted);
  }, []);
  const shown = groups.map((g) => ({ ...g, entries: matchPlaces(g.entries, query) })).filter((g) => g.entries.length);
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={phone ? [] : ['top']}>
      {phone && <ShellTopBar title="Tools" />}
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" testID="tools-hub">
        {!phone && <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Tools</Text>}
        <TextInput value={query} onChangeText={setQuery} placeholder="Find a tool or widget" placeholderTextColor={colors.textMuted}
          accessibilityLabel="Find a tool or widget" testID="tools-hub-search" clearButtonMode="while-editing"
          style={[styles.search, { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius('md', shape.radius) }]} />
        {shown.map((g) => (
          <DestinationList key={g.id} heading={g.title} testID={`tools-group-${g.id}`}
            items={g.entries.map((e) => ({ id: e.id, title: e.title, description: e.description, icon: e.icon, onPress: () => open(e) }))} />
        ))}
        {!shown.length && (
          <View style={styles.empty} testID="tools-hub-empty">
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>No tool matches "{query.trim()}".</Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: SPACING.lg },
  title: { ...TYPOGRAPHY.h1, marginBottom: SPACING.md },
  search: { minHeight: SIZES.touchTarget, borderWidth: 1, paddingHorizontal: SPACING.md, marginBottom: SPACING.lg, ...TYPOGRAPHY.body },
  empty: { paddingVertical: SPACING.xl, alignItems: 'center' },
  emptyText: { ...TYPOGRAPHY.body, textAlign: 'center' },
});

/**
 * Home launchpad sections from the addendum (part 10): tools pinned to Home (shown inline through the widget host, so a
 * pinned calculator works right here), favorite and recently used tools, and recent artifacts. Each hides itself when
 * empty, so Home stays short until the person uses these.
 */
import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../theme';
import { SIZES, SPACING, TYPOGRAPHY, radius } from '../../design/tokens';
import { WidgetFrame } from '../../widgets/host/WidgetFrame';
import { pinnedIn, useWidgetInstances } from '../../widgets/host/instances';
import { useArtifacts } from '../../artifacts/store';
import { useProjectStore } from '../../stores/projectStore';
import { pickByIds } from '../../toolsLibrary/catalog';
import { openLibraryItem, useToolsLibrary } from '../../toolsLibrary/useToolsLibrary';
import { Card, Header, Item } from './HomeSections';
import { recentArtifacts } from './homeSections';

type Nav = { navigate: (screen: string, params?: object) => void };

export const HomePinnedSection: React.FC<{ navigation: Nav }> = ({ navigation }) => {
  const instances = useWidgetInstances((s) => s.instances);
  const pinned = pinnedIn(instances, 'home');
  return (
    <Card testID="home-pinned">
      <Header title={pinned.length ? 'Pinned tools' : 'Widgets'} action={pinned.length ? 'Add' : 'All widgets'}
        onAction={() => navigation.navigate('ToolsLibrary', { pinTo: 'home' })} testID="home-pinned-add" />
      {pinned.length ? (
        <View style={styles.pins}>
          {pinned.map((i) => <WidgetFrame key={i.id} instanceId={i.id} presentation="inline" pinPlace="home" />)}
        </View>
      ) : null}
      <Item icon="plus" title="Create a widget" sub="Build your own from a blank canvas or a starter" testID="home-widgets-create"
        onPress={() => navigation.navigate('CanvasWidget', { start: 'blank' })} />
    </Card>
  );
};

export const HomeFavoritesSection: React.FC<{ navigation: Nav }> = ({ navigation }) => {
  const { colors, shape } = useTheme();
  const { items, favorites, recent } = useToolsLibrary();
  const favs = pickByIds(items, favorites);
  const list = (favs.length ? favs : pickByIds(items, recent)).slice(0, 8);
  return (
    <Card testID="home-favorites">
      <Header title={favs.length ? 'Favorite tools' : list.length ? 'Recently used tools' : 'Tools'} action="All tools"
        onAction={() => navigation.navigate('ToolsLibrary')} testID="home-favorites-all" />
      {list.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {list.map((t) => (
            <Pressable key={t.id} testID={`home-fav-${t.id}`} accessibilityRole="button" accessibilityLabel={`Open ${t.title}`} onPress={() => openLibraryItem(t)}
              style={[styles.chip, { borderColor: colors.border, borderRadius: radius('pill', shape.radius) }]}>
              <Icon name={t.icon} size={SIZES.icon.sm} color={colors.primary} />
              <Text style={[styles.chipText, { color: colors.text }]}>{t.title}</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : (
        <Item icon="grid" title="Open the tools library" sub="Calculator, documents, files, models and more, no chat needed" testID="home-tools-library"
          onPress={() => navigation.navigate('ToolsLibrary')} />
      )}
    </Card>
  );
};

export const HomeArtifactsSection: React.FC<{ navigation: Nav }> = ({ navigation }) => {
  const artifacts = useArtifacts((s) => s.artifacts);
  const projects = useProjectStore((s) => s.projects);
  const locked = useMemo(() => new Set(projects.filter((p) => p.pinVerifier || p.protectedBlob).map((p) => p.id)), [projects]);
  const recent = recentArtifacts(artifacts, locked);
  if (!recent.length) return null;
  return (
    <Card testID="home-artifacts">
      <Header title="Recent artifacts" action="All artifacts" onAction={() => navigation.navigate('Artifacts')} testID="home-artifacts-all" />
      {recent.map((a) => (
        <Item key={a.id} testID={`home-artifact-${a.id}`} icon={a.format === 'code' ? 'code' : a.format === 'csv' ? 'grid' : 'file-text'}
          title={a.title} sub={a.format === 'code' ? `Code${a.language ? `, ${a.language}` : ''}` : a.format.toUpperCase()}
          onPress={() => navigation.navigate('Artifacts', { artifactId: a.id })} />
      ))}
    </Card>
  );
};

const styles = StyleSheet.create({
  pins: { gap: SPACING.sm, paddingHorizontal: SPACING.sm },
  chips: { gap: SPACING.sm, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs },
  chip: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, borderWidth: 1, paddingHorizontal: SPACING.md, minHeight: SIZES.touchTarget },
  chipText: { ...TYPOGRAPHY.bodySmall },
});

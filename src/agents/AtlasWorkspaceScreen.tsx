/**
 * The Atlas agent's workspace (UI/UX spec part 2). Atlas is the built-in specialist for offline preparedness, emergencies
 * and survival. Its old screen, Off-Grid Mode and the Offline Library live here now, instead of in the main navigation.
 * The emergency shortcut (openEmergency) still opens the Emergency screen directly from More, Agents and the shells.
 *
 * Nothing here needs the internet: every entry opens an existing offline screen, and the route stays 'AtlasHub' so old
 * links, search results and home tiles keep working. Laid out by window width (one, two or three columns), never by device.
 */
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SIZES, SPACING, TYPOGRAPHY, radius, widthClassFor } from '../design/tokens';
import { OffGridCard } from '../components/OffGridCard';
import { deviceHasCompass } from '../screens/CompassScreen';
import { useAgentStore } from '../stores/agentStore';
import { installAtlasStarter } from '../learning/starter';
import { isScreenShown } from '../platform/featureSupport';
import { useOfflineLibrary } from '../atlasTools/offlineLibrary';
import { ATLAS_AGENT_ID, ATLAS_LIBRARY_ROUTE, atlasSectionsFor, librarySummary, type AtlasEntry } from './atlasWorkspace';
import { ConnectButton } from '../connect/ConnectButton';

const columnsFor = (width: number): number => {
  const cls = widthClassFor(width);
  if (cls === 'compact') return width >= 420 ? 2 : 1;
  return cls === 'medium' ? 2 : 3;
};

const Row: React.FC<{ icon: string; title: string; sub: string; onPress: () => void; testID: string; disabled?: boolean; busy?: boolean; live?: boolean }> = ({ icon, title, sub, onPress, testID, disabled, busy, live }) => {
  const { colors, shape } = useTheme();
  return (
    <Pressable testID={testID} onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={title} accessibilityHint={sub}
      accessibilityState={{ disabled: !!disabled, busy: !!busy }}
      style={({ pressed, focused }: any) => [styles.row, { backgroundColor: pressed ? colors.surfaceHover : colors.surface, borderColor: focused ? colors.borderFocus : colors.border, borderRadius: radius('lg', shape.radius) }]}>
      <Icon name={icon} size={SIZES.icon.md} color={colors.primary} />
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, { color: colors.text }]}>{title}</Text>
        <Text accessibilityLiveRegion={live ? 'polite' : undefined} style={[styles.rowSub, { color: colors.textSecondary }]}>{sub}</Text>
      </View>
      <Icon name="chevron-right" size={SIZES.icon.sm} color={colors.textMuted} />
    </Pressable>
  );
};

const Tile: React.FC<{ entry: AtlasEntry; width: string; onPress: () => void }> = ({ entry, width, onPress }) => {
  const { colors, shape } = useTheme();
  const tint = entry.urgent ? colors.error : colors.primary;
  return (
    <View style={[styles.tileWrap, { width: width as any }]}>
      <Pressable testID={`atlas-entry-${entry.route}`} onPress={onPress} accessibilityRole="button" accessibilityLabel={entry.label} accessibilityHint={entry.sub}
        style={({ pressed, focused }: any) => [styles.tile, {
          backgroundColor: pressed ? colors.surfaceHover : colors.surface,
          borderColor: focused ? colors.borderFocus : entry.urgent ? colors.error : colors.border,
          borderRadius: radius('lg', shape.radius),
        }]}>
        <Icon name={entry.icon} size={SIZES.icon.lg} color={tint} />
        <Text style={[styles.tileTitle, { color: entry.urgent ? colors.error : colors.text }]}>{entry.label}</Text>
        <Text style={[styles.tileSub, { color: colors.textSecondary }]} numberOfLines={2}>{entry.sub}</Text>
      </Pressable>
    </View>
  );
};

export const AtlasWorkspaceScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const { colors, shape } = useTheme();
  const { width } = useWindowDimensions();
  const cols = columnsFor(width);
  const [hasCompass, setHasCompass] = useState(false);
  useEffect(() => {
    let active = true;
    void deviceHasCompass().then((value) => { if (active) setHasCompass(value); }).catch(() => { if (active) setHasCompass(false); });
    return () => { active = false; };
  }, []);
  const activeAgentId = useAgentStore((s) => s.activeAgentId);
  const setActiveAgent = useAgentStore((s) => s.setActiveAgent);
  const library = useOfflineLibrary((s) => s.files);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sections = atlasSectionsFor({ hasCompass }, (route) => isScreenShown(route));

  const askAtlas = () => { setActiveAgent(ATLAS_AGENT_ID); navigation.navigate('Main', { screen: 'ChatsTab' }); };
  const addCards = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await installAtlasStarter(setMsg);
      const skipped = r.skipped ? `, ${r.skipped} already there` : '';
      setMsg(`Done: ${r.added} documents added${skipped}. Chats in the "Atlas - Emergency" project can quote them.`);
    } catch (e: any) { setMsg(`Could not add them: ${String(e?.message || e)}`); } finally { setBusy(false); }
  };

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" testID="atlas-back" onPress={() => navigation.goBack()} style={styles.back}>
          <Icon name="arrow-left" size={SIZES.icon.md} color={colors.text} />
        </Pressable>
        <View style={[styles.badge, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Icon name="life-buoy" size={SIZES.icon.md} color={colors.primary} />
        </View>
        <View style={styles.headerText}>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Atlas</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>Offline preparedness, emergencies and survival. Everything here works with no internet.</Text>
        </View>
        <ConnectButton />
      </View>
      <ScrollView contentContainerStyle={styles.content} testID="atlas-workspace">
        <Pressable testID="atlas-emergency" onPress={() => navigation.navigate('Emergency')} accessibilityRole="button"
          accessibilityLabel="Emergency" accessibilityHint="Opens the offline emergency cards"
          style={[styles.emergency, { backgroundColor: colors.error, borderRadius: radius('lg', shape.radius) }]}>
          <Icon name="alert-octagon" size={SIZES.icon.lg} color={colors.background} />
          <View style={styles.rowText}>
            <Text style={[styles.emergencyTitle, { color: colors.background }]}>Emergency</Text>
            <Text style={[styles.rowSub, { color: colors.background }]}>First aid and what to do now, step by step</Text>
          </View>
        </Pressable>

        <Row testID="atlas-ask" icon="message-circle" onPress={askAtlas}
          title={`Ask the Atlas agent${activeAgentId === ATLAS_AGENT_ID ? ' (active)' : ''}`}
          sub="Makes Atlas the agent that answers and opens your chats. It answers from the offline cards and library." />

        <View testID="atlas-offgrid"><OffGridCard /></View>

        <Row testID="atlas-library" icon="database" title="Offline Library" sub={librarySummary(library)}
          onPress={() => navigation.navigate(ATLAS_LIBRARY_ROUTE)} />

        {sections.map((s) => (
          <View key={s.id} style={styles.section} testID={`atlas-section-${s.id}`}>
            <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.textMuted }]}>{s.title}</Text>
            <View style={styles.grid}>
              {s.entries.map((e) => <Tile key={e.route} entry={e} width={`${100 / cols}%`} onPress={() => navigation.navigate(e.route)} />)}
            </View>
          </View>
        ))}

        <Row testID="atlas-add-cards" icon="download" onPress={addCards} disabled={busy} busy={busy} live={!!msg}
          title={busy ? 'Adding…' : 'Give the AI the emergency cards'}
          sub={msg ?? 'Creates the "Atlas - Emergency" project with all cards and the Survival Manual so answers can quote them. Takes a minute.'} />
      </ScrollView>
    </SafeAreaView>
  );
};

/** The old route name: links, search and home tiles that open 'AtlasHub' land in the workspace. */
export const AtlasHubScreen = AtlasWorkspaceScreen;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, gap: SPACING.sm },
  back: { minWidth: SIZES.touchTarget, minHeight: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center' },
  badge: { width: 40, height: 40, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  headerText: { flex: 1 },
  title: { ...TYPOGRAPHY.h2 },
  subtitle: { ...TYPOGRAPHY.bodySmall },
  content: { padding: SPACING.lg, paddingBottom: SPACING.xxl, gap: SPACING.md, width: '100%', maxWidth: 1100, alignSelf: 'center' },
  emergency: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, padding: SPACING.lg, minHeight: SIZES.touchTarget },
  emergencyTitle: { ...TYPOGRAPHY.h3 },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, padding: SPACING.md, minHeight: SIZES.touchTarget, borderWidth: StyleSheet.hairlineWidth },
  rowText: { flex: 1 },
  rowTitle: { ...TYPOGRAPHY.body },
  rowSub: { ...TYPOGRAPHY.bodySmall, marginTop: 2 },
  section: { marginTop: SPACING.sm },
  sectionTitle: { ...TYPOGRAPHY.label, textTransform: 'uppercase', marginBottom: SPACING.sm, marginLeft: SPACING.xs },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -SPACING.xs },
  tileWrap: { padding: SPACING.xs },
  tile: { borderWidth: 1, padding: SPACING.md, minHeight: 104, gap: SPACING.xs },
  tileTitle: { ...TYPOGRAPHY.body, fontWeight: '400' },
  tileSub: { ...TYPOGRAPHY.bodySmall },
});

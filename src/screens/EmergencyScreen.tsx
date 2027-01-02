import React, { useMemo, useState } from 'react';
import { StyleSheet, ScrollView, Text, TextInput, TouchableOpacity, View, useWindowDimensions, BackHandler } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { useEmergencyColors, useOffGrid } from '../atlasTools/offGrid';
import { ATLAS_CARDS } from '../learning/atlasCards';
import { speak, stop } from '../atlasVoice/tts';
import { useAtlasVoiceStore } from '../atlasVoice/store';
import { AtlasGames } from '../components/AtlasGames';
import { AtlasEmergencyTools } from '../components/AtlasEmergencyTools';
import { HUE, NIGHT, ON_COLOR, glaze } from '../design/hues';
import { FONT_SIZE, SPACING, TYPOGRAPHY } from '../constants';
import { ConnectButton } from '../connect/ConnectButton';

const COLOR_FFF = ON_COLOR;
const BACKGROUNDCOLOR_1E0202 = NIGHT.deep;
const BORDERWIDTH_1 = 1;
const BORDERWIDTH_0 = 0;
const BORDERCOLOR_5A0E0E = NIGHT.raised;
const COLOR_RGBA_255_255_255_0_85 = glaze(0.85);
const BORDERCOLOR_3F6212 = HUE.lime800;
const BORDERCOLOR_0F766E = HUE.teal700;
const uiStyles = StyleSheet.create({
  textRegular: { fontWeight: '400' },
  spacer: { height: 8 },
  sectionTitle: { fontWeight: '400', marginTop: 14, marginBottom: 6 },
  rowSpaced: { flexDirection: 'row', marginBottom: 6 },
  iconWidth: { fontWeight: '400', width: 28 },
  flexOne: { flex: 1 },
  rowCompact: { flexDirection: 'row', marginBottom: SPACING.xs },
  iconBox: { width: 20 },
  mbSmall: { marginBottom: SPACING.xs },
  headerRow: { flexDirection: 'row', alignItems: 'center', padding: SPACING.md },
  padTight: { padding: 6 },
  headerTitle: { ...TYPOGRAPHY.h2, color: COLOR_FFF, flex: 1, marginLeft: SPACING.sm },
  padSmall: { padding: SPACING.sm },
  controlText: { color: COLOR_FFF, fontSize: FONT_SIZE.subtitle },
  controlTextLarge: { color: COLOR_FFF, fontSize: FONT_SIZE.heading },
  pageContent: { padding: 18, paddingBottom: 120, width: '100%', maxWidth: 900, alignSelf: 'center' },
  chipButton: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', borderWidth: 2 },
  chipButtonPadded: { borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, marginBottom: SPACING.md },
  cardTitle: { fontSize: FONT_SIZE.subtitle, fontWeight: '400', marginLeft: SPACING.sm },
  noteTop: { fontSize: FONT_SIZE.compact, marginTop: SPACING.xl },
  noteTopSmall: { fontSize: FONT_SIZE.compact, marginTop: SPACING.xs },
  screenTitle: { ...TYPOGRAPHY.h2, color: COLOR_FFF, marginLeft: SPACING.sm, flex: 1 },
  wideContent: { padding: 14, paddingBottom: 120, width: '100%', maxWidth: 1200, alignSelf: 'center' },
  buttonLarge: { padding: 15, borderRadius: 12 },
  sectionHeaderRow: { marginBottom: SPACING.md, flexDirection: 'row', alignItems: 'center' },
  sectionHeaderText: { marginLeft: SPACING.md, flex: 1 },
  cardHeading: { fontSize: FONT_SIZE.title, fontWeight: '400' },
  bodySpaced: { fontSize: FONT_SIZE.body, marginBottom: 10 },
  input: { borderRadius: 10, padding: SPACING.md, fontSize: FONT_SIZE.subtitle, marginBottom: SPACING.md },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6 },
  cardRow: { borderColor: BORDERCOLOR_5A0E0E, borderRadius: 14, padding: 18, minHeight: 92, flexDirection: 'row', alignItems: 'center' },
  cardRowText: { marginLeft: 14, flex: 1 },
  cardTitleWhite: { color: COLOR_FFF, fontSize: FONT_SIZE.heading, fontWeight: '400' },
  cardMeta: { color: COLOR_RGBA_255_255_255_0_85, fontSize: FONT_SIZE.compact, marginTop: 2 },
  callout: { marginTop: 14, padding: SPACING.lg, borderRadius: 12, borderWidth: 2, borderColor: BORDERCOLOR_3F6212, flexDirection: 'row', alignItems: 'center' },
  calloutTitle: { fontSize: FONT_SIZE.section, fontWeight: '400', marginLeft: SPACING.md, flex: 1 },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
  actionButton: { flex: 1, padding: 14, borderRadius: 12, borderWidth: 2 },
  rowCenter: { flexDirection: 'row', alignItems: 'center' },
  actionLabel: { fontSize: FONT_SIZE.subtitle, fontWeight: '400', marginLeft: 10, flex: 1 },
  helperText: { fontSize: FONT_SIZE.bodyLarge, marginTop: SPACING.md },
});


/**
 * Atlas emergency screen: the built-in cards, readable instantly with no model loaded.
 * Big buttons, large text, read-aloud. Works fully offline.
 */
type Card = { file: string; id: string; title: string; zone: string; keywords: string; source: string; status: string; body: string };

const ZONE_COLOR: Record<string, string> = {
  Emergency: HUE.red600, 'Water and food': HUE.blue600, Illness: HUE.orange600, Mind: HUE.violet600, 'Power and tools': HUE.gray700, Survival: HUE.lime800,
};
const ZONE_ICON: Record<string, string> = {
  Emergency: 'alert-octagon', 'Water and food': 'droplet', Illness: 'thermometer', Mind: 'heart', 'Power and tools': 'battery-charging', Survival: 'compass',
};

function parse(file: string, raw: string): Card {
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  const meta: Record<string, string> = {};
  (m ? m[1] : '').split('\n').forEach((l) => {
    const i = l.indexOf(':');
    if (i > 0) meta[l.slice(0, i).trim()] = l.slice(i + 1).trim();
  });
  return {
    file, id: meta.id || file, title: meta.title || file, zone: meta.zone || 'Emergency',
    keywords: meta.keywords || '', source: meta.source || '', status: meta.status || '', body: (m ? m[2] : raw).trim(),
  };
}

const plain = (s: string) => s.replace(/\*\*/g, '');

function Rich({ text, color, size }: { text: string; color: string; size: number }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <Text style={{ color, fontSize: size, lineHeight: size * 1.4 }}>
      {parts.map((p, i) => (p.startsWith('**') ? <Text key={i} style={uiStyles.textRegular}>{p.slice(2, -2)}</Text> : p))}
    </Text>
  );
}

function CardBody({ card, colors, size }: { card: Card; colors: any; size: number }) {
  return (
    <View>
      {card.body.split('\n').map((line, i) => {
        const l = line.trimEnd();
        if (!l.trim()) return <View key={i} style={uiStyles.spacer} />;
        if (l.startsWith('## ')) return <Text key={i} style={[{ color: colors.text, fontSize: size + 3 }, uiStyles.sectionTitle]}>{plain(l.slice(3))}</Text>;
        const num = l.match(/^(\d+)\.\s+(.*)$/);
        if (num) return (
          <View key={i} style={uiStyles.rowSpaced}>
            <Text style={[{ color: ZONE_COLOR[card.zone] || colors.primary, fontSize: size }, uiStyles.iconWidth]}>{num[1]}.</Text>
            <View style={uiStyles.flexOne}><Rich text={num[2]} color={colors.text} size={size} /></View>
          </View>
        );
        if (l.startsWith('- ')) return (
          <View key={i} style={uiStyles.rowCompact}>
            <Text style={[{ color: colors.textSecondary, fontSize: size }, uiStyles.iconBox]}>•</Text>
            <View style={uiStyles.flexOne}><Rich text={l.slice(2)} color={colors.text} size={size} /></View>
          </View>
        );
        return <View key={i} style={uiStyles.mbSmall}><Rich text={l} color={colors.text} size={size} /></View>;
      })}
    </View>
  );
}

export const EmergencyScreen: React.FC = () => {
  React.useEffect(() => () => stop(), []); // stop reading aloud when leaving the screen
  const navigation = useNavigation<any>();
  const { colors: baseColors } = useTheme();
  const colors = useEmergencyColors(baseColors);
  const night = useOffGrid((st) => st.nightRed);
  const setNight = useOffGrid((st) => st.setNightRed);
  const bar = (c: string) => (night ? NIGHT.bar : c);
  const { width } = useWindowDimensions();
  const cards = useMemo(() => Object.entries(ATLAS_CARDS).map(([f, r]) => parse(f, r)), []);
  const [open, setOpen] = useState<Card | null>(null);
  const [gamesOpen, setGamesOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [q, setQ] = useState('');
  const [size, setSize] = useState(width >= 720 ? 20 : 17);
  const speaking = useAtlasVoiceStore((s) => s.speakingKey !== null && s.speakingMessageId === 'emergency-card');
  const cols = width >= 1000 ? 3 : width >= 600 ? 2 : 1;

  useFocusEffect(React.useCallback(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (open) { stop(); setOpen(null); return true; }
      return false;
    });
    return () => sub.remove();
  }, [open]));

  const shown = cards.filter((c) => {
    const s = q.trim().toLowerCase();
    return !s || `${c.title} ${c.keywords} ${c.zone}`.toLowerCase().includes(s);
  });

  if (open) {
    const zc = ZONE_COLOR[open.zone] || colors.primary;
    return (
      <SafeAreaView style={[uiStyles.flexOne, { backgroundColor: colors.background }]} edges={['top']}>
        <View style={[uiStyles.headerRow, { backgroundColor: bar(zc) }]}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" hitSlop={8} onPress={() => { stop(); setOpen(null); }} style={uiStyles.padTight}><Icon name="arrow-left" size={24} color={ON_COLOR} /></TouchableOpacity>
          <Text style={uiStyles.headerTitle} numberOfLines={2}>{open.title}</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Smaller text" hitSlop={8} onPress={() => setSize((s) => Math.max(14, s - 2))} style={uiStyles.padSmall}><Text style={uiStyles.controlText}>A-</Text></TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Larger text" hitSlop={8} onPress={() => setSize((s) => Math.min(30, s + 2))} style={uiStyles.padSmall}><Text style={uiStyles.controlTextLarge}>A+</Text></TouchableOpacity>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={uiStyles.pageContent}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={speaking ? 'Stop reading' : 'Read aloud'}
            onPress={() => (speaking ? stop() : speak(open.body.replace(/\*\*/g, '').replace(/^## /gm, ''), 'emergency-card'))}
            style={[uiStyles.chipButton, { borderColor: zc }, uiStyles.chipButtonPadded]}
          >
            <Icon name={speaking ? 'volume-x' : 'volume-2'} size={20} color={zc} />
            <Text style={[{ color: zc }, uiStyles.cardTitle]}>{speaking ? 'Stop reading' : 'Read aloud'}</Text>
          </TouchableOpacity>
          <CardBody card={open} colors={colors} size={size} />
          <Text style={[{ color: colors.textMuted }, uiStyles.noteTop]}>Source: {open.source}</Text>
          <Text style={[{ color: colors.textMuted }, uiStyles.noteTopSmall]}>{open.status}</Text>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[uiStyles.flexOne, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={[uiStyles.headerRow, { backgroundColor: bar(HUE.red600) }]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" hitSlop={8} onPress={() => navigation.goBack()} style={uiStyles.padTight}><Icon name="arrow-left" size={24} color={ON_COLOR} /></TouchableOpacity>
        <Text style={uiStyles.screenTitle}>Emergency</Text>
        <TouchableOpacity accessibilityRole="button" onPress={() => setNight(!night)} style={uiStyles.padSmall} accessibilityLabel="Red night mode" accessibilityState={{ selected: night }}><Icon name="moon" size={20} color={ON_COLOR} /></TouchableOpacity>
        <ConnectButton />
      </View>
      <AtlasGames visible={gamesOpen} onClose={() => setGamesOpen(false)} />
      <AtlasEmergencyTools visible={toolsOpen} onClose={() => setToolsOpen(false)} />
      <ScrollView contentContainerStyle={uiStyles.wideContent} keyboardShouldPersistTaps="handled">
        <TouchableOpacity onPress={() => setToolsOpen(true)} accessibilityRole="button" style={[uiStyles.buttonLarge, { backgroundColor: colors.surface }, uiStyles.sectionHeaderRow]} accessibilityLabel={"Emergency tools"} >
          <Icon name="tool" size={23} color={colors.primary} />
          <View style={uiStyles.sectionHeaderText}><Text style={[{ color: colors.text }, uiStyles.cardHeading]}>Emergency tools</Text><Text style={{ color: colors.textSecondary }}>SOS signal · daylight left · kit checklists · survival drills</Text></View>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Offline Arcade games" onPress={() => setGamesOpen(true)} style={[uiStyles.buttonLarge, { backgroundColor: colors.surface }, uiStyles.sectionHeaderRow]}>
          <Icon name="grid" size={23} color={colors.primary} />
          <View style={uiStyles.sectionHeaderText}><Text style={[{ color: colors.text }, uiStyles.cardHeading]}>Offline Arcade</Text><Text style={{ color: colors.textSecondary }}>Standalone games · no model or internet needed</Text></View>
        </TouchableOpacity>
        <Text style={[{ color: colors.textSecondary }, uiStyles.bodySpaced]}>
          If someone may die (heavy bleeding, not breathing, unconscious): get help if any exists, then open the card. These work with no AI and no internet.
        </Text>
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Search: bleeding, snake, water, fever..."
          placeholderTextColor={colors.textMuted}
          accessibilityLabel="Search emergency cards"
          autoCorrect={false}
          returnKeyType="search"
          style={[{ backgroundColor: colors.surface, color: colors.text }, uiStyles.input]}
        />
        <View style={uiStyles.chipWrap}>
          {shown.map((c) => {
            const zc = ZONE_COLOR[c.zone] || colors.primary;
            return (
              <View key={c.file} style={[{ width: `${100 / cols}%` }, uiStyles.padTight]}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`${c.title}. ${c.zone}`}
                  onPress={() => setOpen(c)}
                  style={[{ backgroundColor: night ? BACKGROUNDCOLOR_1E0202 : zc, borderWidth: night ? BORDERWIDTH_1 : BORDERWIDTH_0 }, uiStyles.cardRow]}
                >
                  <Icon name={ZONE_ICON[c.zone] || 'alert-circle'} size={30} color={ON_COLOR} />
                  <View style={uiStyles.cardRowText}>
                    <Text style={uiStyles.cardTitleWhite}>{c.title}</Text>
                    <Text style={uiStyles.cardMeta}>{c.zone}</Text>
                  </View>
                </TouchableOpacity>
              </View>
            );
          })}
        </View>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Open the full Survival Manual" onPress={() => navigation.navigate('SurvivalManual')} style={uiStyles.callout}>
          <Icon name="book-open" size={22} color={HUE.lime800} />
          <Text style={[{ color: colors.text }, uiStyles.calloutTitle]}>Full Survival Manual (water, fire, shelter, food, plants, first aid...)</Text>
          <Icon name="chevron-right" size={20} color={colors.textMuted} />
        </TouchableOpacity>
        <View style={uiStyles.actionRow}>
          {[{ label: 'Map & my location', icon: 'map', to: 'Maps' }, { label: 'Phrases', icon: 'globe', to: 'Phrases' }].map((b) => (
            <TouchableOpacity key={b.to} accessibilityRole="button" accessibilityLabel={b.label} onPress={() => navigation.navigate(b.to)} style={[uiStyles.actionButton, { borderColor: night ? BORDERCOLOR_5A0E0E : BORDERCOLOR_0F766E }, uiStyles.rowCenter]}>
              <Icon name={b.icon} size={20} color={night ? NIGHT.accent : HUE.teal700} />
              <Text style={[{ color: colors.text }, uiStyles.actionLabel]}>{b.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        {shown.length === 0 && <Text style={[{ color: colors.textSecondary }, uiStyles.helperText]}>No card matches. Try a simpler word, or ask the Atlas agent in a chat.</Text>}
      </ScrollView>
    </SafeAreaView>
  );
};

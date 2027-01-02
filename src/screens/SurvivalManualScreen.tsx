import React, { useMemo, useRef, useState } from 'react';
import { StyleSheet, BackHandler, Image, Linking, Modal, ScrollView, Text, TextInput, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect, useRoute } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import Markdown from '@ronradtke/react-native-markdown-display';
import { useTheme } from '../theme';
import { useEmergencyColors, useOffGrid } from '../atlasTools/offGrid';
import { SURVIVAL_CHAPTERS, SurvivalChapter } from '../survival/content';
import { SURVIVAL_IMAGES } from '../survival/images';
import { useSurvivalStore } from '../survival/store';
import { speak, stop } from '../atlasVoice/tts';
import { useAtlasVoiceStore } from '../atlasVoice/store';
import { prepareMessageForSpeech } from '../utils/messageContent';
import { useMotionReduced } from '../design/motion';
import { HUE, NIGHT, ON_COLOR } from '../design/hues';
import { FONT_SIZE, SPACING, TYPOGRAPHY } from '../constants';
import { ConnectButton } from '../connect/ConnectButton';

const BACKGROUNDCOLOR_FFF = HUE.white;
const COLOR_888 = HUE.gray400;
const COLOR_FFF = ON_COLOR;
const COLOR_333 = HUE.gray800;
const uiStyles = StyleSheet.create({
  figure: { alignItems: 'center', marginVertical: 10 },
  figureImage: { backgroundColor: BACKGROUNDCOLOR_FFF, borderRadius: 6 },
  figureCaption: { fontSize: FONT_SIZE.small, color: COLOR_888, marginTop: SPACING.xs, textAlign: 'center' },
  notesInput: { borderRadius: 8, padding: SPACING.md, minHeight: 90, marginTop: SPACING.sm, fontSize: FONT_SIZE.bodyLarge },
  flexOne: { flex: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'center', padding: SPACING.md },
  headerButton: { padding: 6 },
  headerTitle: { ...TYPOGRAPHY.h2, color: COLOR_FFF, flex: 1, marginLeft: SPACING.sm },
  headerAction: { padding: SPACING.sm },
  whiteText: { color: COLOR_FFF },
  headerActionLarge: { color: COLOR_FFF, fontSize: FONT_SIZE.title },
  chapterContent: { padding: 18, paddingBottom: 120, width: '100%', maxWidth: 920, alignSelf: 'center' },
  notesTitle: { fontSize: FONT_SIZE.subtitle, fontWeight: '400', marginTop: SPACING.xl },
  sourceNote: { fontSize: FONT_SIZE.small, marginTop: SPACING.xl },
  zoomModal: { flex: 1, backgroundColor: BACKGROUNDCOLOR_FFF, justifyContent: 'center' },
  zoomImage: { width: '100%', height: '85%' },
  zoomCaption: { textAlign: 'center', color: COLOR_333, padding: SPACING.md },
  listHeaderTitle: { ...TYPOGRAPHY.h2, color: COLOR_FFF, marginLeft: SPACING.sm, flex: 1 },
  listContent: { padding: 14, paddingBottom: 120, width: '100%', maxWidth: 1200, alignSelf: 'center' },
  searchInput: { borderRadius: 10, padding: SPACING.md, fontSize: FONT_SIZE.subtitle, marginBottom: SPACING.md },
  gridRow: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -5 },
  gridCell: { padding: 5 },
  chapterCard: { borderRadius: 12, padding: SPACING.lg, flexDirection: 'row', alignItems: 'center', minHeight: 64 },
  chapterTitle: { fontSize: FONT_SIZE.section, fontWeight: '400', marginLeft: SPACING.md, flex: 1 },
  matchCount: { fontSize: FONT_SIZE.small },
  snippet: { fontSize: FONT_SIZE.small, paddingHorizontal: SPACING.sm, paddingTop: SPACING.xs },
  emptyText: { marginTop: 10 },
});


const ICONS: Record<string, string> = {
  Introduction: 'info', Psychology: 'smile', Power: 'battery-charging', Planning: 'clipboard', Kits: 'briefcase', Apps: 'smartphone',
  Medicine: 'plus-square', Shelter: 'home', Water: 'droplet', Fire: 'zap', Food: 'coffee', Plants: 'feather', Animals: 'eye',
  Tools: 'tool', CarRepair: 'truck', BasicMechanicalSkills: 'settings', BlackoutDriving: 'moon', Desert: 'sun', Tropical: 'cloud-rain',
  Cold: 'cloud-snow', Sea: 'anchor', WaterCrossing: 'navigation', DirectionFinding: 'compass', Signaling: 'radio', RopesAndKnots: 'link',
  DangerousArthropods: 'alert-triangle', 'Poisonous-Plants': 'alert-octagon', FishAndMollusks: 'anchor', ManMadeHazards: 'alert-circle',
};

function ManualImage({ src, alt, width, onZoom }: { src: string; alt: string; width: number; onZoom: (src: string, alt: string) => void }) {
  const mod = SURVIVAL_IMAGES[src];
  if (!mod) return null;
  const meta = Image.resolveAssetSource(mod);
  const w = Math.min(width, meta?.width ? meta.width * 1.6 : width);
  const h = meta?.width ? (w * meta.height) / meta.width : w * 0.6;
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={alt || 'Survival manual picture'} accessibilityHint="Tap to enlarge" activeOpacity={0.85} onPress={() => onZoom(src, alt)} style={uiStyles.figure}>
      <Image source={mod} style={[{ width: w, height: h }, uiStyles.figureImage]} resizeMode="contain" accessible={false} />
      {!!alt && <Text style={uiStyles.figureCaption}>{alt} (tap to enlarge)</Text>}
    </TouchableOpacity>
  );
}

/** Own state while typing, saved when you leave the box - so the long chapter does not re-render per key. */
function NotesBox({ id, colors }: { id: string; colors: any }) {
  const [text, setText] = useState(() => useSurvivalStore.getState().notes[id] || '');
  const save = () => useSurvivalStore.getState().setNote(id, text);
  React.useEffect(() => () => { useSurvivalStore.getState().setNote(id, textRef.current); }, [id]);
  const textRef = useRef(text);
  textRef.current = text;
  return (
    <TextInput
      value={text}
      onChangeText={setText}
      onBlur={save}
      placeholder="Add your own notes for this chapter (saved on this phone)"
      accessibilityLabel="Your notes for this chapter"
      placeholderTextColor={colors.textMuted}
      multiline
      textAlignVertical="top"
      style={[{ backgroundColor: colors.surface, color: colors.text }, uiStyles.notesInput]}
    />
  );
}

/** The Survival Manual (ligi/SurvivalManual, based on US Army FM 21-76), fully offline with pictures. */
/** The manual's image rule as a plain element builder, kept outside the screen so it is not a component created during render. */
function manualImageRule(node: any, width: number, onZoom: (src: string, alt: string) => void) {
  return <ManualImage key={node.key} src={node.attributes?.src || ''} alt={node.attributes?.alt || node.content || ''} width={width} onZoom={onZoom} />;
}

export const SurvivalManualScreen: React.FC = () => {
  React.useEffect(() => () => stop(), []); // stop reading aloud when leaving the screen
  const navigation = useNavigation<any>();
  const { colors: baseColors } = useTheme();
  const colors = useEmergencyColors(baseColors);
  const night = useOffGrid((st) => st.nightRed);
  const setNight = useOffGrid((st) => st.setNightRed);
  const bar = (c: string) => (night ? NIGHT.bar : c);
  const { width } = useWindowDimensions();
  const route = useRoute<any>();
  const [chapter, setChapter] = useState<SurvivalChapter | null>(() => SURVIVAL_CHAPTERS.find((c) => c.id === route.params?.chapterId) || null);
  const [q, setQ] = useState('');
  const [size, setSize] = useState(width >= 720 ? 18 : 16);
  const scrollRef = useRef<ScrollView>(null);
  const scrollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reducedMotion = useMotionReduced();
  const speaking = useAtlasVoiceStore((s) => s.speakingKey !== null && s.speakingMessageId === 'survival-chapter');
  const colW = Math.min(width, 920) - 36;
  const cols = width >= 1000 ? 3 : width >= 600 ? 2 : 1;

  useFocusEffect(React.useCallback(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (chapter) { stop(); setChapter(null); return true; }
      return false;
    });
    return () => sub.remove();
  }, [chapter]));

  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return SURVIVAL_CHAPTERS.map((c) => ({ c, count: 0, titleHit: false }));
    return SURVIVAL_CHAPTERS
      .map((c) => {
        const titleHit = c.title.toLowerCase().includes(s);
        const body = (c.md.toLowerCase().match(new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length;
        return { c, count: body, titleHit, rank: body + (titleHit ? 1000 : 0) };
      })
      .filter((x) => x.count > 0 || x.titleHit)
      .sort((a, b) => b.rank - a.rank);
  }, [q]);

  const setPos = useSurvivalStore((st) => st.setPos);
  const [zoom, setZoom] = useState<{ src: string; alt: string } | null>(null);
  const lastSave = useRef(0);

  React.useEffect(() => () => { if (scrollTimer.current) clearTimeout(scrollTimer.current); }, []);

  const openChapter = (id: string) => {
    const c = SURVIVAL_CHAPTERS.find((x) => x.id === id);
    if (!c) return;
    stop();
    setChapter(c);
    // Pick up where you left off in this chapter.
    const y = useSurvivalStore.getState().pos[id] || 0;
    if (scrollTimer.current) clearTimeout(scrollTimer.current);
    scrollTimer.current = setTimeout(() => { scrollTimer.current = null; scrollRef.current?.scrollTo({ y, animated: false }); }, 350);
  };

  const snippetFor = (c: SurvivalChapter, term: string) => {
    const s = term.trim().toLowerCase();
    if (!s) return '';
    const plainMd = c.md.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/[#*>_`]/g, '');
    const i = plainMd.toLowerCase().indexOf(s);
    if (i < 0) return '';
    return `...${plainMd.slice(Math.max(0, i - 50), i + s.length + 70).replace(/\s+/g, ' ').trim()}…`;
  };

  const mdStyles = useMemo(() => ({
    body: { color: colors.text, fontSize: size, lineHeight: size * 1.5 },
    heading1: { color: colors.text, fontSize: size + 8, fontWeight: '400' as const, marginTop: 16, marginBottom: 8 },
    heading2: { color: colors.text, fontSize: size + 6, fontWeight: '400' as const, marginTop: 16, marginBottom: 8 },
    heading3: { color: colors.primary, fontSize: size + 3, fontWeight: '400' as const, marginTop: 18, marginBottom: 6 },
    heading4: { color: colors.text, fontSize: size + 1, fontWeight: '400' as const, marginTop: 12 },
    blockquote: { backgroundColor: colors.surface, borderLeftColor: colors.primary, borderLeftWidth: 4, paddingHorizontal: 12, paddingVertical: 6 },
    link: { color: colors.primary, textDecorationLine: 'underline' as const },
    table: { borderColor: colors.border },
    tr: { borderColor: colors.border },
    code_inline: { backgroundColor: colors.surface, color: colors.text },
    bullet_list_icon: { color: colors.textSecondary },
    ordered_list_icon: { color: colors.textSecondary },
  }), [colors, size]);

  const rules = useMemo(() => ({
    image: (node: any) => manualImageRule(node, colW, (src, alt) => setZoom({ src, alt })),
  }), [colW]);

  const onLink = (url: string) => {
    const id = url.replace(/^\.?\//, '').replace(/\.md$/, '').split('#')[0];
    if (SURVIVAL_CHAPTERS.some((c) => c.id === id)) { openChapter(id); return false; }
    if (/^https?:/.test(url)) Linking.openURL(url).catch(() => undefined);
    return false;
  };

  if (chapter) {
    return (
      <SafeAreaView style={[uiStyles.flexOne, { backgroundColor: colors.background }]} edges={['top']}>
        <View style={[uiStyles.headerRow, { backgroundColor: bar(HUE.lime800) }]}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" hitSlop={8} onPress={() => { stop(); setChapter(null); }} style={uiStyles.headerButton}><Icon name="arrow-left" size={22} color={ON_COLOR} /></TouchableOpacity>
          <Text style={uiStyles.headerTitle} numberOfLines={1}>{chapter.title}</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={speaking ? 'Stop reading' : 'Read aloud'} onPress={() => (speaking ? stop() : speak(prepareMessageForSpeech(chapter.md.replace(/!\[[^\]]*\]\([^)]*\)/g, '')), 'survival-chapter'))} style={uiStyles.headerAction}>
            <Icon name={speaking ? 'volume-x' : 'volume-2'} size={20} color={ON_COLOR} />
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Smaller text" onPress={() => setSize((s) => Math.max(13, s - 2))} style={uiStyles.headerAction}><Text style={uiStyles.whiteText}>A-</Text></TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Larger text" onPress={() => setSize((s) => Math.min(28, s + 2))} style={uiStyles.headerAction}><Text style={uiStyles.headerActionLarge}>A+</Text></TouchableOpacity>
          <ConnectButton title="Survival Manual" color={ON_COLOR} />
        </View>
        <ScrollView
          ref={scrollRef}
          scrollEventThrottle={500}
          onScroll={(e) => {
            const now = Date.now();
            if (now - lastSave.current > 1500) { lastSave.current = now; setPos(chapter.id, e.nativeEvent.contentOffset.y); }
          }}
          contentContainerStyle={uiStyles.chapterContent}
          keyboardShouldPersistTaps="handled"
        >
          <Markdown style={mdStyles} rules={rules} onLinkPress={onLink}>{chapter.md}</Markdown>
          <Text style={[{ color: colors.text }, uiStyles.notesTitle]}>My notes</Text>
          <NotesBox key={chapter.id} id={chapter.id} colors={colors} />
          <Text style={[{ color: colors.textMuted }, uiStyles.sourceNote]}>
            From the Survival Manual (github.com/ligi/SurvivalManual), based on US Army FM 21-76. Community edited; not medical advice.
          </Text>
        </ScrollView>
        <Modal visible={!!zoom} transparent={false} animationType={reducedMotion ? 'none' : 'fade'} onRequestClose={() => setZoom(null)}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close enlarged picture" activeOpacity={1} onPress={() => setZoom(null)} style={uiStyles.zoomModal}>
            {!!zoom && !!SURVIVAL_IMAGES[zoom.src] && (
              <Image source={SURVIVAL_IMAGES[zoom.src]} style={uiStyles.zoomImage} resizeMode="contain" accessibilityLabel={zoom.alt || 'Survival manual picture'} />
            )}
            <Text style={uiStyles.zoomCaption}>{zoom?.alt} · tap to close (turn the phone sideways for more detail)</Text>
          </TouchableOpacity>
        </Modal>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[uiStyles.flexOne, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={[uiStyles.headerRow, { backgroundColor: bar(HUE.lime800) }]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" hitSlop={8} onPress={() => navigation.goBack()} style={uiStyles.headerButton}><Icon name="arrow-left" size={22} color={ON_COLOR} /></TouchableOpacity>
        <Text style={uiStyles.listHeaderTitle}>Survival Manual</Text>
        <TouchableOpacity accessibilityRole="button" onPress={() => setNight(!night)} style={uiStyles.headerAction} accessibilityLabel="Red night mode" accessibilityState={{ selected: night }}><Icon name="moon" size={20} color={ON_COLOR} /></TouchableOpacity>
        <ConnectButton title="Survival Manual" color={ON_COLOR} />
      </View>
      <ScrollView contentContainerStyle={uiStyles.listContent} keyboardShouldPersistTaps="handled">
        <TextInput
          value={q} onChangeText={setQ}
          placeholder="Search the manual: snare, purify, splint, shelter..."
          placeholderTextColor={colors.textMuted}
          accessibilityLabel="Search the survival manual"
          autoCorrect={false}
          returnKeyType="search"
          style={[{ backgroundColor: colors.surface, color: colors.text }, uiStyles.searchInput]}
        />
        <View style={uiStyles.gridRow}>
          {results.map(({ c, count, titleHit }) => (
            <View key={c.id} style={[{ width: `${100 / cols}%` }, uiStyles.gridCell]}>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Open chapter: ${c.title}`} onPress={() => openChapter(c.id)} style={[{ backgroundColor: colors.surface }, uiStyles.chapterCard]}>
                <Icon name={ICONS[c.id] || 'book-open'} size={22} color={HUE.lime800} />
                <Text style={[{ color: colors.text }, uiStyles.chapterTitle]}>{c.title}</Text>
                {(count > 0 || titleHit) && <Text style={[{ color: colors.textMuted }, uiStyles.matchCount]}>{titleHit ? 'title' : `${count}×`}</Text>}
              </TouchableOpacity>
              {!!q.trim() && count > 0 && !titleHit && (
                <Text style={[{ color: colors.textSecondary }, uiStyles.snippet]} numberOfLines={2}>{snippetFor(c, q)}</Text>
              )}
            </View>
          ))}
        </View>
        {results.length === 0 && <Text style={[{ color: colors.textSecondary }, uiStyles.emptyText]}>Nothing found. Try one simple word.</Text>}
      </ScrollView>
    </SafeAreaView>
  );
};

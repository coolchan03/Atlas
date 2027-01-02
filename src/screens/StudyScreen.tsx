import React, { useRef, useState } from 'react';
import { StyleSheet, ActivityIndicator, Alert, BackHandler, Platform, ScrollView, Text, TextInput, TouchableOpacity, View, Modal, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { useProjectStore } from '../stores';
import { MarkdownText } from '../components/MarkdownText';
import { useInWideFrame } from '../components/WideFrameContext';
import { PodcastVoicePicker } from '../components/PodcastVoicePicker';
import { Fold } from '../components/Fold';
import { ExternalLinkFeedback, useExternalLink } from '../components/ExternalLinkFeedback';
import { SPACING, TYPOGRAPHY, FONT_SIZE } from '../constants';
import { useBriefMedia, type BriefMediaState } from '../study/useBriefMedia';
import { castLine, nativeEpisodeQueue, growingEpisodeQueue, isGrowing, preRenderEpisode, playLine, playJingle, setPodcastSpeed, stopPodcastAudio } from '../atlasVoice/podcastAudio';
import * as nativePlayer from '../atlasVoice/nativeAudioPlayer';
import { storyJumps, currentStory } from '../study/storyJumps';
import { resumeLine } from '../study/listenPosition';
import { playEpisode } from '../study/playEpisode';
import { BRIEF_PROJECT, STORY_PAUSE_SECONDS, useBriefPrefs } from '../atlasTools/dailyBrief';
import { generate, generatePodcast, podcastContextWarning, modelSpeed, useStudyStore, StudyResult, Source } from '../study/engine';
import { PodcastOptionsForm, DEFAULT_PODCAST, type PodcastChoices } from '../components/PodcastOptionsForm';
import { briefingSummary, briefingTranscript, safeFileName, saveMarkdown, studyMarkdown } from '../study/exportFiles';
import { deckSlides, savePptx } from '../study/pptx';
import { ProjectLearningGame } from '../components/ProjectLearningGame';
import { ProjectGame } from '../components/games/ProjectGame';
import { generateGame, PROJECT_GAMES, type GameType } from '../study/games/generate';
import { dueItems, streakFrom, useStudyProgress } from '../study/progress';
import logger from '../utils/logger';
import { briefTrace, noteBriefTrace } from '../atlasVoice/briefTrace';
import { shareItem } from '../utils/shareItem';
import { EpisodeAudioButtons } from './EpisodeAudioButtons';
import { speakAndWait, stop, listVoices, TtsVoice, keepScreenOn } from '../atlasVoice/tts';
import { useAtlasVoiceStore } from '../atlasVoice/store';
import { cancelVideoExport, exportSlidesVideo, openVideo, shareVideo, videoExportAvailable, VideoExportCancelled, type SavedVideo, type VideoProgress } from '../services/videoExport';
import { whatToTry } from '../utils/whatToTry';
import { HUE, ON_COLOR, greenWash, scrim } from '../design/hues';
import { ConnectButton } from '../connect/ConnectButton';
const BACKGROUNDCOLOR_RGBA_0_0_0_0_5 = scrim(0.5);
const FONTWEIGHT_400 = '400';
const FONTWEIGHT_600 = '400';
const BORDERCOLOR_16A34A = HUE.green600;
const BACKGROUNDCOLOR_RGBA_22_163_74_0_12 = greenWash(0.12);
const BACKGROUNDCOLOR_TRANSPARENT = 'transparent';
const COLOR_16A34A = HUE.green600;
const BORDERLEFTCOLOR_2563EB = HUE.blue600;
const OPACITY_1 = 1;
const OPACITY_0_55 = 0.55;
const BACKGROUNDCOLOR_0F172A = HUE.slate900;
const COLOR_FFF = ON_COLOR;
const FONTSIZE_26 = 26;
const FONTSIZE_18 = 18;
const COLOR_CBD5E1 = HUE.slate300;
const FONTSIZE_19 = 19;
const FONTSIZE_15 = 15;
const WIDTH_33_3 = '33.3%';
const WIDTH_50 = '50%';
const SPACE_6 = SPACING.xs + SPACING.xxs;
const SPACE_10 = SPACING.sm + SPACING.xxs;
const SPACE_14 = SPACING.md + SPACING.xxs;
const SPACE_18 = SPACING.lg + SPACING.xxs;
const SPACE_20 = SPACING.lg + SPACING.xs;
const SPACE_22 = SPACING.lg + SPACING.xs + SPACING.xxs;
const uiStyles = StyleSheet.create({
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', marginTop: SPACE_6 },
  chip: { borderRadius: 10, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, marginRight: SPACE_6, marginTop: SPACING.xs, minHeight: 48, justifyContent: 'center' },
  small: { fontSize: FONT_SIZE.small },
  listRow: { flexDirection: 'row', alignItems: 'center', padding: SPACE_14, borderBottomWidth: 1 },
  mrMedium: { marginRight: SPACING.md },
  screenTitle: { ...TYPOGRAPHY.h2, flex: 1 },
  modalScrim: { flex: 1, backgroundColor: BACKGROUNDCOLOR_RGBA_0_0_0_0_5, justifyContent: 'center', padding: SPACE_20 },
  modalCard: { borderRadius: 12, padding: SPACING.lg, maxHeight: '75%' },
  textRegular: { fontWeight: '400' },
  smallSpaced: { fontSize: FONT_SIZE.small, marginBottom: SPACING.sm },
  mbSmall: { marginBottom: SPACING.sm, minHeight: 48, justifyContent: 'center' },
  bodyText: { fontSize: FONT_SIZE.bodyLarge, lineHeight: 22 },
  flexOne: { flex: 1 },
  pageContent: { padding: SPACING.lg, paddingBottom: SPACING.xxl * 3 + SPACING.xl, width: '100%', maxWidth: 920, alignSelf: 'center' },
  rowSpaced: { flexDirection: 'row', marginTop: SPACING.md },
  mrLarge: { marginRight: SPACE_22, minHeight: 48, justifyContent: 'center' },
  body: { fontSize: FONT_SIZE.body },
  input: { minHeight: 90, justifyContent: 'center' },
  inputText: { fontSize: FONT_SIZE.title },
  mtTiny: { marginTop: SPACING.xs },
  subtitle: { fontSize: FONT_SIZE.subtitle, fontWeight: '400' },
  field: { marginTop: SPACING.sm, padding: SPACE_10, borderRadius: 8, borderWidth: 1, minHeight: 48, justifyContent: 'center' },
  fieldLabel: { marginTop: SPACING.sm, fontWeight: '400' },
  mtMicro: { marginTop: SPACING.xxs },
  statText: { fontSize: FONT_SIZE.subtitle, fontWeight: '400', textAlign: 'center', marginVertical: SPACING.sm },
  quote: { borderLeftWidth: 4 },
  quoteText: { fontSize: FONT_SIZE.subtitle },
  tab: { flexDirection: 'row', alignItems: 'center', marginRight: SPACE_18, paddingVertical: SPACE_6, minHeight: 48 },
  tabLabel: { fontSize: FONT_SIZE.bodyLarge, marginLeft: SPACING.sm },
  tabPlain: { flexDirection: 'row', alignItems: 'center', paddingVertical: SPACE_6, minHeight: 48 },
  rowCenter: { flexDirection: 'row', alignItems: 'center' },
  tabMeta: { fontSize: FONT_SIZE.small, marginTop: SPACING.xs },
  bar: { height: 6, borderRadius: 3 },
  mtSmall: { marginTop: SPACING.sm },
  buttonTop: { marginTop: SPACE_10, alignSelf: 'flex-start', minHeight: 48, justifyContent: 'center' },
  topSmall: { marginTop: SPACE_10 },
  toolRow: { flexDirection: 'row', marginTop: SPACE_6 },
  mrWide: { marginRight: SPACE_20, minHeight: 48, justifyContent: 'center' },
  center: { justifyContent: 'center' },
  mtSmallGap: { marginTop: SPACE_6 },
  hint: { fontSize: FONT_SIZE.compact, lineHeight: 18, marginBottom: SPACE_10 },
  textArea: { borderRadius: 10, padding: SPACING.md, fontSize: FONT_SIZE.bodyLarge },
  centerButton: { borderRadius: 10, padding: SPACING.md, alignItems: 'center', justifyContent: 'center', marginTop: SPACING.sm, minHeight: 48 },
  centerButtonText: { color: COLOR_FFF, fontWeight: '400' },
  gridRow: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -SPACING.xs, marginTop: SPACE_10 },
  gridCell: { padding: SPACING.xs },
  gridCard: { marginBottom: 0, minHeight: 84 },
  gridTitle: { fontSize: FONT_SIZE.bodyLarge, fontWeight: '400', marginTop: SPACE_6 },
  sectionTitle: { fontWeight: '400', marginTop: SPACE_18, marginBottom: SPACING.xs, fontSize: FONT_SIZE.subtitle },
  sectionHint: { fontSize: FONT_SIZE.small, marginBottom: SPACE_6 },
  rowText: { marginLeft: SPACE_10, flex: 1 },
  gridWrap: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -SPACING.xs },
  gridButton: { padding: SPACING.md, borderRadius: 10 },
  textRegularAlt: { fontWeight: '400' },
  buttonLeft: { marginTop: SPACE_6, alignSelf: 'flex-start', minHeight: 48, justifyContent: 'center' },
  sectionHeading: { fontWeight: '400', marginTop: SPACE_18, marginBottom: SPACE_6 },
  rowTextFlex: { flex: 1, marginLeft: SPACE_10 },
  padTight: { padding: SPACE_6, minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  bottomSheetScrim: { flex: 1, backgroundColor: BACKGROUNDCOLOR_RGBA_0_0_0_0_5, justifyContent: 'flex-end' },
  bottomSheet: { borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: SPACE_18, width: '100%', maxWidth: 720, alignSelf: 'center' },
  sheetTitle: { fontSize: FONT_SIZE.title, fontWeight: '400' },
  sheetNote: { fontSize: FONT_SIZE.small, marginTop: SPACING.md },
  rowActions: { flexDirection: 'row', gap: SPACE_10, marginTop: SPACING.lg },
  choiceButton: { flex: 1, padding: SPACE_14, borderRadius: 10, borderWidth: 1, minHeight: 48, justifyContent: 'center' },
  alignCenter: { alignItems: 'center' },
  choiceButtonPrimary: { flex: 2, padding: SPACE_14, borderRadius: 10, minHeight: 48, justifyContent: 'center' },
  primaryText: { color: COLOR_FFF, fontWeight: '400' },
  card: { borderRadius: 12, padding: SPACING.md, marginBottom: SPACING.md },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACE_18 },
  pagerButton: { width: 58, height: 58, borderRadius: 29 },
  centerBoth: { alignItems: 'center', justifyContent: 'center' },
  pagerLabel: { height: 28, justifyContent: 'center', marginTop: SPACING.sm },
  overflowHidden: { overflow: 'hidden' },
  progressTrack: { height: 6 },
  progressThumb: { position: 'absolute', top: 6 },
  dot: { width: 16, height: 16, borderRadius: 8 },
  spreadRow: { flexDirection: 'row', justifyContent: 'space-between' },
  touchTarget: { minHeight: 48, justifyContent: 'center' },
});


const KINDS: { kind: StudyResult['kind']; label: string; icon: string; desc: string }[] = [
  { kind: 'guide', label: 'Study guide', icon: 'book', desc: 'Summary, key ideas, terms' },
  { kind: 'formulas', label: 'Formula sheet', icon: 'percent', desc: 'Formulas, rules and numbers on one page' },
  { kind: 'cards', label: 'Flashcards', icon: 'layers', desc: 'Tap to flip' },
  { kind: 'quiz', label: 'Quiz', icon: 'check-square', desc: 'Multiple choice' },
  { kind: 'crossword', label: 'Crossword', icon: 'grid', desc: 'Terms and clues from project sources' },
  { kind: 'wordsearch', label: 'Word search', icon: 'search', desc: 'Find words from your documents' },
  { kind: 'match', label: 'Matching game', icon: 'link', desc: 'Connect terms to definitions' },
  { kind: 'outline', label: 'Mind map', icon: 'share-2', desc: 'Outline of the topic' },
  { kind: 'rubric' as any, label: 'Rubric check', icon: 'check-circle', desc: 'Paste a rubric and your draft: see which criteria you have not addressed' },
  { kind: 'plan' as any, label: 'Study plan', icon: 'calendar', desc: 'Exams in the order you sit them, daily targets, what is behind' },
  { kind: 'practice' as any, label: 'Practice questions', icon: 'edit-3', desc: 'Exam-style questions from your documents, checked in code, with review' },
  { kind: 'podcast', label: 'Podcast', icon: 'headphones', desc: 'An episode read aloud, with a time bar' },
  { kind: 'slides', label: 'Slides', icon: 'film', desc: 'Present them, save as PowerPoint, or save as a narrated video' },
];

/** Sources row: [1] [2] ... tap to read the exact passage an item came from. */
function SourceChips({ nums, sources, onOpen, colors }: { nums: number[]; sources: Source[]; onOpen: (s: Source) => void; colors: any }) {
  const list = nums.map((n) => sources.find((s) => s.n === n)).filter(Boolean) as Source[];
  if (!list.length) return null;
  return (
    <View style={uiStyles.chipRow}>
      {list.map((s) => (
        <TouchableOpacity key={s.n} onPress={() => onOpen(s)} accessibilityRole="button" accessibilityLabel={`Source ${s.n}: ${s.doc}`} style={[{ backgroundColor: colors.background }, uiStyles.chip]}>
          <Text style={[{ color: colors.primary }, uiStyles.small]}>[{s.n}] {s.origin === 'web' ? 'web: ' : s.origin === 'library' ? 'library: ' : ''}{s.doc.replace(/\.(md|txt|pdf)$/i, '').slice(0, 28)}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

export const StudyScreen: React.FC = () => {
  const inWideFrame = useInWideFrame();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const projectId: string = route.params?.projectId;
  /** Open one saved item directly (e.g. a daily briefing); back then leaves the screen. */
  const openAt: number | undefined = route.params?.openAt;
  const { colors } = useTheme();
  const sourceLink = useExternalLink();
  const { width, height: windowHeight } = useWindowDimensions();
  const project = useProjectStore((s) => s.projects.find((p) => p.id === projectId));
  const learningEnabled = project?.allowLearningActivities !== false;
  const savedRaw = useStudyStore((s) => s.saved[projectId]);
  const saved = savedRaw || [];
  const add = useStudyStore((s) => s.add);
  const remove = useStudyStore((s) => s.remove);
  const [topic, setTopic] = useState('');
  const progressItems = useStudyProgress((s) => s.items);
  const doneDays = useStudyProgress((s) => s.doneDays);
  const dueCount = React.useMemo(() => dueItems(projectId).length, [progressItems, projectId]); // eslint-disable-line react-hooks/exhaustive-deps
  const streak = streakFrom(doneDays);
  const [busy, setBusy] = useState<string | null>(null);
  const [view, setView] = useState<StudyResult | null>(() => (openAt ? (useStudyStore.getState().saved[projectId] || []).find((r) => r.createdAt === openAt) ?? null : null));
  const [src, setSrc] = useState<Source | null>(null);
  const [flipped, setFlipped] = useState<Record<number, boolean>>({});
  const [picked, setPicked] = useState<Record<number, number>>({});
  const [playing, setPlaying] = useState<number | null>(null);
  const [media, setMedia] = useState<BriefMediaState>('off'); // the briefing's phone notification: playing, paused (keeps its place) or gone
  const lastBrief = useRef<{ items: { text: string; pitch: number; voice?: string }[]; source: { audioKey: string; storyStarts: number[] } } | null>(null);
  const stopRef = useRef(false);
  const stopEpisode = useRef(false);
  const [podOpen, setPodOpen] = useState(false);
  const [pod, setPod] = useState<PodcastChoices>(DEFAULT_PODCAST);
  const [voices, setVoices] = useState<TtsVoice[]>([]);
  React.useEffect(() => {
    void listVoices('en').then(setVoices).catch(() => setVoices([]));
    return () => { stopRef.current = true; stopEpisode.current = true; stop(); stopPodcastAudio(); cancelVideoExport(); keepScreenOn(false, 'study'); }; // leaving the screen stops playback
  }, []);
  // Android back button closes the open item (and stops audio) instead of leaving the screen.
  React.useEffect(() => {
    if (!view) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { stopRef.current = true; stop(); stopPodcastAudio(); setPlaying(null); if (openAt) { navigation.goBack(); return true; } setView(null); return true; });
    return () => sub.remove();
  }, [view, navigation, openAt]);
  // Different installed voices for different hosts; with fewer voices, vary the pitch instead.
  const castVoice = (host: string, hosts: number) => castLine(host, hosts, voices);
  // A new host voice picked for the show that is open: its audio is made again in the new voices (lines already in them are kept).
  const hostPicks = useAtlasVoiceStore((s) => s.podcastVoices);
  const seenPicks = useRef(hostPicks);
  React.useEffect(() => {
    if (seenPicks.current === hostPicks) return; // opening a show is not a change of voices
    seenPicks.current = hostPicks;
    if (!view?.podcast || !voices.length) return;
    const lines = view.podcast.map((l) => ({ text: l.text, ...castLine(l.host, view.hosts ?? 2, voices) }));
    preRenderEpisode(`${projectId}-${view.createdAt}`, lines);
  }, [hostPicks]); // eslint-disable-line react-hooks/exhaustive-deps -- only a change of the picked voices re-renders
  const rate = useAtlasVoiceStore((s) => s.rate);
  const [itemStart, setItemStart] = useState(0);
  const [resumeAt, setResumeAt] = useState(() => {
    const r = openAt ? (useStudyStore.getState().saved[projectId] || []).find((x) => x.createdAt === openAt) : undefined;
    return r?.podcast ? resumeLine(useBriefPrefs.getState().listened, `${projectId}-${r.createdAt}`, r.podcast.length) : 0;
  });
  const [, setTick] = useState(0);
  const playToken = useRef(0);
  /** Whether a show is running, owned by the play routine itself. The intro tune is decided from this, not from the render's `playing` state, which a stale callback can still see as set. */
  const runningRef = useRef(false);
  React.useEffect(() => {
    if (playing === null) return;
    const t = setInterval(() => setTick((x) => x + 1), 500);
    return () => clearInterval(t);
  }, [playing]);
  /** Rough speaking time of a text in seconds (about 155 words a minute at normal speed). */
  const secs = (t: string) => Math.max(1.5, (t.split(/\s+/).filter(Boolean).length / 2.6) / (rate || 1) + 0.4);

  /** Study results are saved with the app's ordinary data, outside a protected project's vault. */
  const blockedByProtection = (): boolean => {
    if (!project?.pinVerifier) return false;
    Alert.alert('Protected project', 'Study results are saved outside the PIN lock, so they cannot be made for a protected project. Permanently remove its protection first, or use a different project.');
    return true;
  };

  const makeEpisode = async () => {
    if (blockedByProtection()) return;
    stopEpisode.current = false;
    setPodOpen(false);
    setBusy('Podcast');
    keepScreenOn(true, 'study'); // long job: don't let the phone sleep and pause it
    try {
      const r = await generatePodcast(projectId, { ...pod, hosts: voices.length >= 2 ? pod.hosts : 1, shouldStop: () => stopEpisode.current }, (m) => setBusy(m));
      add(projectId, r);
      setResumeAt(0);
      setView(r);
    } catch (e: any) {
      Alert.alert('Could not make the episode', whatToTry(e));
    } finally { setBusy(null); keepScreenOn(false, 'study'); }
  };

  const runGame = async (type: GameType) => {
    if (blockedByProtection()) return;
    const label = PROJECT_GAMES.find((g) => g.type === type)?.label || 'Game';
    setBusy(label);
    keepScreenOn(true, 'study');
    try {
      const r = await generateGame(projectId, type, { topic, onStep: (m) => setBusy(m) });
      // Review and daily read live progress; they are not worth saving as items.
      if (type !== 'review' && type !== 'daily') add(projectId, r);
      setResumeAt(0);
      setView(r);
    } catch (e: any) {
      Alert.alert('Could not make the game', whatToTry(e));
    } finally { setBusy(null); keepScreenOn(false, 'study'); }
  };

  const run = async (kind: StudyResult['kind']) => {
    if (blockedByProtection()) return;
    if ((kind as string) === 'rubric') { navigation.navigate('Rubric'); return; }
    if ((kind as string) === 'plan') { navigation.navigate('Planner'); return; }
    if ((kind as string) === 'practice') { navigation.navigate('Practice', { projectId }); return; }
    if (kind === 'podcast') { setPod((p) => ({ ...p, prompt: p.prompt || topic })); setPodOpen(true); return; }
    if (kind === 'answer' && !topic.trim()) { Alert.alert('Type a question first'); return; }
    setBusy(kind === 'answer' ? 'Answering' : KINDS.find((k) => k.kind === kind)?.label || kind);
    try {
      const r = await generate(projectId, kind, topic);
      add(projectId, r);
      setFlipped({}); setPicked({}); setResumeAt(0);
      setView(r);
    } catch (e: any) {
      Alert.alert('Could not make it', whatToTry(e));
    } finally { setBusy(null); }
  };

  /** Plays from line `from`. A podcast (with `source`) plays from pre-rendered audio files; the daily briefing also has tunes. */
  const play = async (items: { text: string; pitch: number; voice?: string }[], from = 0, source?: { audioKey: string; storyStarts: number[] }) => {
    const my = ++playToken.current;
    stop();
    stopPodcastAudio(); // a line playing from a file would otherwise play on top of the new one
    stopRef.current = false;
    noteBriefTrace(`[POD] play pressed at line ${from}`);
    keepScreenOn(true, 'study');
    let finished = false;
    const prefs = useBriefPrefs.getState();
    const audioKey = source?.audioKey;
    const isBrief = !!audioKey && audioKey.startsWith(`${BRIEF_PROJECT}-`);
    setPodcastSpeed(isBrief ? prefs.speed ?? 1 : 1);
    if (isBrief && source) { lastBrief.current = { items, source }; setMedia('playing'); }
    // Stories are told like cards: a chime, then a quiet beat so each one lands before the next starts.
    // The opening tune plays whenever the show is started from stopped (including carrying on where you left off), not when you skip within it.
    const introDue = !runningRef.current;
    runningRef.current = true;
    const tunes = isBrief && prefs.jingles !== false ? { storyStarts: source!.storyStarts, pauseSeconds: STORY_PAUSE_SECONDS, intro: introDue } : undefined;
    const isStopped = () => stopRef.current || playToken.current !== my;
    const onLine = (i: number) => {
      setPlaying(i); setResumeAt(i); setItemStart(Date.now());
      if (isBrief) useBriefPrefs.getState().set({ listened: { key: audioKey!, line: i } });
    };
    try {
      // On Android, hand the full queue to the native foreground service so playback
      // continues even when the app is backgrounded (the JS AudioContext pauses then).
      let usedNative = false;
      if (Platform.OS === 'android' && audioKey && nativePlayer.isAvailable()) {
        const queueOpts = { from, tunes, jingleVolume: prefs.jingleVolume ?? 'normal', speed: isBrief ? prefs.speed ?? 1 : 1 };
        // A player that can take more files while it plays starts after the first line and gets the rest as they are made.
        const growable = nativePlayer.supportsGrowing();
        const queue = growable ? await growingEpisodeQueue(audioKey, items, queueOpts) : await nativeEpisodeQueue(audioKey, items, queueOpts);
        if (queue && !isStopped()) {
          usedNative = true;
          finished = await new Promise<boolean>((resolve) => {
            let settled = false;
            const settle = (result: boolean) => {
              if (settled) return;
              settled = true;
              clearInterval(poll);
              unP(); unF(); unE();
              resolve(result);
            };
            const unP = nativePlayer.onProgress((fileIdx) => {
              noteBriefTrace(`[POD] playing file ${fileIdx + 1} of ${queue.paths.length}${queue.lineAtIndex.has(fileIdx) ? ' (line '.concat(String(queue.lineAtIndex.get(fileIdx)), ')') : ' (a tune or pause)'}`);
              const lineIdx = queue.lineAtIndex.get(fileIdx);
              if (lineIdx !== undefined) onLine(lineIdx);
            });
            const unF = nativePlayer.onFinished(() => settle(true));
            // A tune that cannot be played is skipped by the native player, which carries on: it must not end the show.
            const unE = nativePlayer.onError((message) => { logger.warn(`[POD] native player: ${message}`); noteBriefTrace(`[POD] native player: ${message}`); if (/_jingles/.test(message)) return; settle(false); });
            // Poll isStopped() so the native service halts when the user taps stop.
            const poll = setInterval(() => { if (isStopped()) { nativePlayer.stop(); settle(false); } }, 500);
            const playOpts = { startIndex: 0, speed: isBrief ? prefs.speed ?? 1 : 1 };
            if (isGrowing(queue)) {
              nativePlayer.playGrowing([...queue.paths], playOpts);
              queue.grow(nativePlayer.append, isStopped).catch((e: unknown) => {
                logger.warn(`[POD] could not add the rest of the briefing: ${String((e as Error)?.message ?? e)}`);
                nativePlayer.append([], false); // let the player finish what it has instead of waiting for more
              });
            } else nativePlayer.play(queue.paths, playOpts);
          });
        }
      }
      if (!usedNative) {
        finished = await playEpisode({ count: items.length, from, tunes }, {
          stopped: isStopped,
          jingle: (kind) => playJingle(kind, prefs.jingleVolume ?? 'normal'),
          pause: async (seconds) => {
            const end = Date.now() + seconds * 1000;
            while (Date.now() < end) { if (isStopped()) return false; await new Promise((r) => setTimeout(r, 200)); }
            return !isStopped();
          },
          onLine,
          line: (i) => (audioKey ? playLine(audioKey, items, i) : speakAndWait(items[i].text, { pitch: items[i].pitch, voice: items[i].voice || '' })),
        });
      }
    } catch (e: any) {
      Alert.alert('Playback stopped', whatToTry(e));
    }
    if (playToken.current !== my) return; // a newer play (seek) took over
    runningRef.current = false;
    keepScreenOn(false, 'study');
    setPlaying(null);
    if (finished) { setResumeAt(0); if (isBrief) { useBriefPrefs.getState().set({ listened: null }); setMedia('off'); } }
  };
  // Opened from a widget's "latest news" tap: play the briefing once the voices are known.
  const autoPlayed = useRef(false);
  React.useEffect(() => {
    if (route.params?.autoPlay !== true || autoPlayed.current || !view?.podcast || !voices.length) return;
    autoPlayed.current = true;
    const items = view.podcast.map((l) => ({ text: l.text, ...castVoice(l.host, view.hosts ?? 2) }));
    void play(items, resumeAt, { audioKey: `${projectId}-${view.createdAt}`, storyStarts: view.storyStarts ?? [] });
  }, [view, voices]); // eslint-disable-line react-hooks/exhaustive-deps -- plays once, when the briefing and voices are ready
  const halt = () => {
    playToken.current++; stopRef.current = true; stop(); stopPodcastAudio();
    if (nativePlayer.isAvailable()) nativePlayer.stop();
    runningRef.current = false;
    keepScreenOn(false, 'study'); setPlaying(null);
    setMedia((m) => (m === 'playing' ? 'paused' : m));
  };
  /** The briefing player's own account of its last run: the queue, each file it reached, anything the phone's player skipped. */
  const showBriefTrace = () => {
    const lines = briefTrace();
    const quality = lines.filter((l) => l.includes('[BRIEF]'));
    const recent = lines.filter((l) => !l.includes('[BRIEF]')).slice(-18); // whole lines, newest last, the quality line first
    const text = lines.length ? [...quality, ...recent].join('\n') : 'Nothing has been played yet. Press play, then look here.';
    Alert.alert('What just happened', text, [{ text: 'Close', style: 'cancel' }, { text: 'Share', onPress: () => { void shareItem({ title: 'Atlantis briefing trace', text }); } }]);
  };
  const playBrief = (from: number) => { const b = lastBrief.current; if (b) void play(b.items, from, b.source); };
  const briefLine = playing ?? resumeAt;
  const storyNow = view ? Math.max(0, currentStory(storyJumps(view), briefLine)) : 0;
  useBriefMedia(media, { line: storyNow, total: Math.max(1, view ? storyJumps(view).length : 1), unit: 'Story' }, {
    onPlay: () => playBrief(resumeAt), onPause: halt, onStop: () => { halt(); setMedia('off'); },
    onJump: (d) => { const starts = [0, ...(lastBrief.current?.source.storyStarts ?? [])].sort((a, b) => a - b); const to = d > 0 ? starts.find((n) => n > briefLine) : [...starts].reverse().find((n) => n < briefLine) ?? 0; if (to !== undefined) playBrief(to); },
  });

  const [exporting, setExporting] = useState<VideoProgress | null>(null);
  const [savedVideo, setSavedVideo] = useState<SavedVideo | null>(null);
  React.useEffect(() => { setSavedVideo(null); }, [view]); // a saved video belongs to the slides it was made from
  const saveVideo = async (title: string, slides: NonNullable<StudyResult['slides']>) => {
    halt();
    setSavedVideo(null);
    setExporting({ fraction: 0, stage: 'voice' });
    keepScreenOn(true, 'study'); // encoding takes minutes; don't let the phone sleep
    try {
      setSavedVideo(await exportSlidesVideo(title, slides, setExporting));
    } catch (e: any) {
      if (!(e instanceof VideoExportCancelled)) Alert.alert('Could not save the video', whatToTry(e));
    } finally { setExporting(null); keepScreenOn(false, 'study'); }
  };
  const askSaveVideo = (title: string, slides: NonNullable<StudyResult['slides']>) => {
    if (project?.pinVerifier) {
      Alert.alert('Save outside the lock?', 'This project is PIN protected. The video is saved in your gallery (Movies/Atlas) without the PIN lock, and anything that can see your gallery can play it.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Save video', onPress: () => { void saveVideo(title, slides); } },
      ]);
      return;
    }
    void saveVideo(title, slides);
  };
  const stageText = (p: VideoProgress) => (p.stage === 'voice' ? 'Recording the voice' : p.stage === 'audio' ? 'Encoding the sound' : 'Drawing the slides');
  const textHeading = (r: StudyResult) => r.title || `${KINDS.find((k) => k.kind === r.kind)?.label || 'Answer'}${r.topic ? ': '.concat(String(r.topic)) : ''}`;
  const shareText = async (r: StudyResult) => {
    await shareItem({ title: textHeading(r), text: studyMarkdown(r, textHeading(r)) });
  };
  const saveText = async (r: StudyResult) => {
    try {
      const name = await saveMarkdown(safeFileName(textHeading(r), 'md'), studyMarkdown(r, textHeading(r)));
      if (name) Alert.alert('Saved', name);
    } catch (e: any) { Alert.alert('Could not save the file', whatToTry(e)); }
  };
  const saveBriefing = async (r: StudyResult, what: 'transcript' | 'summary') => {
    try {
      const h = textHeading(r);
      const name = await saveMarkdown(safeFileName(what === 'summary' ? `${h} summary` : h, 'md'), what === 'summary' ? briefingSummary(r, h) : briefingTranscript(r, h));
      if (name) Alert.alert('Saved', name);
    } catch (e: any) { Alert.alert('Could not save the file', whatToTry(e)); }
  };
  const savePowerPoint = async (r: StudyResult) => {
    try {
      const title = r.title || r.topic || 'Atlantis slides';
      const name = await savePptx(safeFileName(title, 'pptx'), title, deckSlides(title, r.topic && r.topic !== title ? r.topic : '', { slides: r.slides ?? [], sources: r.sources }));
      if (name) Alert.alert('Saved', name);
    } catch (e: any) { Alert.alert('Could not save the PowerPoint', whatToTry(e)); }
  };
  const openSource = (s: Source) => { sourceLink.reset(); setSrc(s); };
  const card = { backgroundColor: colors.surface, borderRadius: 10, padding: SPACE_14, marginBottom: SPACE_10 };

  const header = (title: string, back: () => void) => inWideFrame ? null : (
    <View style={[uiStyles.listRow, { borderBottomColor: colors.border }]}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" onPress={back} style={[uiStyles.mrMedium, uiStyles.touchTarget]}><Icon name="arrow-left" size={20} color={colors.text} /></TouchableOpacity>
      <Text style={[{ color: colors.text }, uiStyles.screenTitle]} numberOfLines={1}>{title}</Text>
      {busy && <ActivityIndicator color={colors.primary} />}
      <ConnectButton />
    </View>
  );

  const sourceModal = (
    <Modal visible={!!src} transparent animationType="fade" onRequestClose={() => setSrc(null)}>
      <TouchableOpacity activeOpacity={1} onPress={() => setSrc(null)} accessibilityRole="button" accessibilityLabel="Close source" style={uiStyles.modalScrim}>
        <View style={[{ backgroundColor: colors.surface }, uiStyles.modalCard]}>
          <Text accessibilityRole="header" style={[{ color: colors.primary }, uiStyles.textRegular]}>Source [{src?.n}]</Text>
          <Text style={[{ color: colors.textSecondary }, uiStyles.smallSpaced]}>{src?.doc} · part {src?.part}</Text>
          {!!src?.url && (
            <>
              <TouchableOpacity onPress={() => { void sourceLink.open(src.url); }} style={uiStyles.mbSmall} testID="study-source-link" accessibilityRole="link" accessibilityLabel="Open the full article (needs internet)">
                <Text style={{ color: colors.primary }}>Open the full article (needs internet)</Text>
              </TouchableOpacity>
              <ExternalLinkFeedback link={sourceLink} url={src.url} testID="study-source-link" />
            </>
          )}
          <ScrollView keyboardShouldPersistTaps="handled"><Text style={[{ color: colors.text }, uiStyles.bodyText]}>{src?.text}</Text></ScrollView>
        </View>
      </TouchableOpacity>
    </Modal>
  );

  if (view) {
    const v = view;
    return (
      <SafeAreaView style={[uiStyles.flexOne, { backgroundColor: colors.background }]} edges={['top']}>
        {header(v.title || `${KINDS.find((k) => k.kind === v.kind)?.label || 'Answer'}${v.topic ? ': '.concat(String(v.topic)) : ''}`, () => { halt(); if (openAt) navigation.goBack(); else setView(null); })}
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={uiStyles.pageContent}>
          {!!v.text && (
            <View style={card}>
              <MarkdownText>{v.text}</MarkdownText>
              <SourceChips nums={[...new Set([...v.text.matchAll(/\[(\d{1,2})\]/g)].map((m) => Number(m[1])))]} sources={v.sources} onOpen={openSource} colors={colors} />
              <View style={uiStyles.rowSpaced}>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Share" onPress={() => { void shareText(v); }} style={uiStyles.mrLarge}>
                  <Text style={[{ color: colors.primary }, uiStyles.body]}>Share</Text>
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Save as file in Markdown" onPress={() => { void saveText(v); }} style={uiStyles.touchTarget}>
                  <Text style={[{ color: colors.primary }, uiStyles.body]}>Save as file (Markdown)</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
          {v.kind !== 'game' && (v.crossword || v.wordSearch || v.learningTerms) && <ProjectLearningGame key={v.createdAt} activity={v} onOpenSource={openSource} />}
          {v.kind === 'game' && <ProjectGame key={v.createdAt} result={v} projectId={projectId} onOpenSource={openSource} />}
          {v.cards?.map((c, i) => (
            <TouchableOpacity key={i} style={[card, uiStyles.input]} onPress={() => setFlipped((f) => ({ ...f, [i]: !f[i] }))} accessibilityRole="button" accessibilityLabel={`Flashcard ${i + 1}. ${flipped[i] ? 'Answer shown' : 'Tap to flip'}`} accessibilityState={{ expanded: !!flipped[i] }}>
              <Text style={[{ color: colors.textMuted }, uiStyles.small]}>{flipped[i] ? 'Answer' : `Card ${i + 1} · tap to flip`}</Text>
              <Text style={[{ color: colors.text }, uiStyles.inputText, { fontWeight: flipped[i] ? FONTWEIGHT_400 : FONTWEIGHT_600 }, uiStyles.mtTiny]}>{flipped[i] ? c.a : c.q}</Text>
              {flipped[i] && <SourceChips nums={c.src} sources={v.sources} onOpen={openSource} colors={colors} />}
            </TouchableOpacity>
          ))}
          {v.quiz?.map((q, i) => (
            <View key={i} style={card}>
              <Text style={[{ color: colors.text }, uiStyles.subtitle]}>{i + 1}. {q.q}</Text>
              {q.options.map((o, j) => {
                const chosen = picked[i] === j;
                const show = picked[i] !== undefined;
                const right = j === q.answer;
                return (
                  <TouchableOpacity key={j} disabled={show} onPress={() => setPicked((p) => ({ ...p, [i]: j }))}
                    accessibilityRole="button" accessibilityLabel={`${'ABCD'[j]}: ${o}`} accessibilityState={{ disabled: show, selected: chosen }}
                    style={[uiStyles.field, { borderColor: show && right ? BORDERCOLOR_16A34A : chosen ? colors.error : colors.border, backgroundColor: show && right ? BACKGROUNDCOLOR_RGBA_22_163_74_0_12 : BACKGROUNDCOLOR_TRANSPARENT }]}>
                    <Text style={{ color: colors.text }}>{'ABCD'[j]}) {o}</Text>
                  </TouchableOpacity>
                );
              })}
              {picked[i] !== undefined && (
                <View>
                  <Text style={[{ color: picked[i] === q.answer ? COLOR_16A34A : colors.error }, uiStyles.fieldLabel]}>{picked[i] === q.answer ? 'Correct' : `Answer: ${'ABCD'[q.answer]}`}</Text>
                  {!!q.why && <Text style={[{ color: colors.textSecondary }, uiStyles.mtMicro]}>{q.why}</Text>}
                  <SourceChips nums={q.src} sources={v.sources} onOpen={openSource} colors={colors} />
                </View>
              )}
            </View>
          ))}
          {v.quiz && Object.keys(picked).length === v.quiz.length && (
            <Text style={[{ color: colors.text }, uiStyles.statText]}>
              Score: {v.quiz.filter((q, i) => picked[i] === q.answer).length} / {v.quiz.length}
            </Text>
          )}
          {v.podcast && (
            <View>
              <Fold title="Change the host voices" testID="show-host-voices">
                <Text style={[{ color: colors.textSecondary }, uiStyles.sheetNote]}>Pick a voice for each host. The audio is made again in the new voices; press play when it is ready.</Text>
                <PodcastVoicePicker hosts={v.hosts ?? 2} />
              </Fold>
              {(() => {
                const items = v.podcast!.map((l) => ({ text: l.text, ...castVoice(l.host, v.hosts ?? 2) }));
                return (
                  <MediaBar durations={items.map((x) => secs(x.text))} playing={playing} resumeAt={resumeAt} itemStart={itemStart} colors={colors}
                    onPlay={(i) => play(items, i, { audioKey: `${projectId}-${v.createdAt}`, storyStarts: v.storyStarts ?? [] })} onPause={halt} label="podcast" />
                );
              })()}
              <TouchableOpacity onPress={showBriefTrace} accessibilityRole="button" accessibilityLabel="Show what just happened while this played" testID="brief-what-happened" style={uiStyles.touchTarget}>
                <Text style={[{ color: colors.primary }, uiStyles.sheetNote]}>What just happened</Text>
              </TouchableOpacity>
              {(() => {
                const jumps = storyJumps(v);
                if (!jumps.length) return null;
                const now = currentStory(jumps, playing ?? resumeAt);
                return (
                  <>
                  <Text style={[jumpStyles.count, { color: colors.textMuted }]} testID="story-jump-count">{jumps.length} stories. Swipe the row to see them all.</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator style={jumpStyles.row} testID="story-jumps">
                    {jumps.map((j, k) => (
                      <TouchableOpacity key={`${j.line}-${j.label}`} testID={`story-jump-${k}`} accessibilityRole="button" accessibilityLabel={`Play story ${k + 1}: ${j.label}`}
                        onPress={() => play(v.podcast!.map((x) => ({ text: x.text, ...castVoice(x.host, v.hosts ?? 2) })), j.line, { audioKey: `${projectId}-${v.createdAt}`, storyStarts: v.storyStarts ?? [] })}
                        style={[jumpStyles.chip, { backgroundColor: k === now ? colors.primary : colors.surface }]}>
                        <Text style={[jumpStyles.text, { color: k === now ? colors.background : colors.text }]}>{k + 1}. {j.label}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                  </>
                );
              })()}
              {v.podcast.map((l, i) => (
                <TouchableOpacity key={i} activeOpacity={0.8} onPress={() => play(v.podcast!.map((x) => ({ text: x.text, ...castVoice(x.host, v.hosts ?? 2) })), i, { audioKey: `${projectId}-${v.createdAt}`, storyStarts: v.storyStarts ?? [] })}
                  accessibilityRole="button" accessibilityLabel={`Play host line ${i + 1}`} accessibilityState={{ selected: playing === i }}
                  style={[card, [uiStyles.quote, { borderLeftColor: l.host === 'A' ? BORDERLEFTCOLOR_2563EB : l.host === 'B' ? HUE.amber600 : HUE.green600, opacity: playing === null || playing === i ? OPACITY_1 : OPACITY_0_55 }]]}>
                  <Text style={[{ color: colors.textMuted }, uiStyles.small]}>{(v.hosts ?? 2) === 1 ? 'Narrator' : `Host ${l.host}`}</Text>
                  <Text style={[{ color: colors.text }, uiStyles.quoteText]}>{l.text}</Text>
                </TouchableOpacity>
              ))}
              <View style={uiStyles.chipRow}>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Export transcript" testID="export-briefing" onPress={() => { void saveBriefing(v, 'transcript'); }} style={uiStyles.tab}>
                  <Icon name="download" size={18} color={colors.primary} />
                  <Text style={[{ color: colors.primary }, uiStyles.tabLabel]}>Export transcript</Text>
                </TouchableOpacity>
                {!!v.headlines?.length && (
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel="Export news summary" testID="export-briefing-summary" onPress={() => { void saveBriefing(v, 'summary'); }} style={uiStyles.tabPlain}>
                    <Icon name="file-text" size={18} color={colors.primary} />
                    <Text style={[{ color: colors.primary }, uiStyles.tabLabel]}>Export news summary</Text>
                  </TouchableOpacity>
                )}
              </View>
              {(() => {
                const brief = projectId === BRIEF_PROJECT;
                const prefs = useBriefPrefs.getState();
                return (
                  <EpisodeAudioButtons audioKey={`${projectId}-${v.createdAt}`} title={textHeading(v)} items={v.podcast!.map((l) => ({ text: l.text, ...castVoice(l.host, v.hosts ?? 2) }))}
                    tunes={brief && prefs.jingles !== false ? { storyStarts: v.storyStarts ?? [], pauseSeconds: STORY_PAUSE_SECONDS, intro: true } : undefined} jingleVolume={prefs.jingleVolume ?? 'normal'} />
                );
              })()}
              <SourceChips nums={v.sources.map((s) => s.n)} sources={v.sources} onOpen={openSource} colors={colors} />
            </View>
          )}
          {v.slides && (
            <View>
              {(() => {
                const items = v.slides!.map((x) => ({ text: `${x.title}. ${x.narration}`, pitch: 1 }));
                return (
                  <MediaBar durations={items.map((x) => secs(x.text))} playing={playing} resumeAt={resumeAt} itemStart={itemStart} colors={colors}
                    onPlay={(i) => play(items, i)} onPause={halt} label="video" />
                );
              })()}
              <View style={[card, uiStyles.mtTiny]}>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Save as PowerPoint" onPress={() => { void savePowerPoint(v); }} style={[uiStyles.rowCenter, uiStyles.touchTarget]}>
                  <Icon name="file-text" size={18} color={colors.primary} />
                  <Text style={[{ color: colors.primary }, uiStyles.tabLabel]}>Save as PowerPoint (.pptx)</Text>
                </TouchableOpacity>
                <Text style={[{ color: colors.textMuted }, uiStyles.tabMeta]}>Made on this phone. You choose where it is saved, for example Downloads. Opens in PowerPoint, Google Slides and Keynote.</Text>
              </View>
              {videoExportAvailable() && (
                <View style={[card, uiStyles.mtTiny]}>
                  {exporting ? (
                    <View>
                      <Text style={[{ color: colors.text }, uiStyles.body]}>{stageText(exporting)}... {Math.round(exporting.fraction * 100)}%</Text>
                      <View style={[uiStyles.bar, { backgroundColor: colors.background }, uiStyles.mtSmall]}>
                        <View style={[uiStyles.bar, { backgroundColor: colors.primary, width: `${Math.round(exporting.fraction * 100)}%` }]} />
                      </View>
                      <TouchableOpacity onPress={cancelVideoExport} style={uiStyles.buttonTop} accessibilityRole="button" accessibilityLabel="Cancel video export">
                        <Text style={[{ color: colors.primary }, uiStyles.body]}>Cancel</Text>
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <View>
                      <TouchableOpacity onPress={() => askSaveVideo(v.title || v.topic || 'Atlantis video', v.slides!)} style={[uiStyles.rowCenter, uiStyles.touchTarget]} accessibilityRole="button" accessibilityLabel="Save as video">
                        <Icon name="download" size={18} color={colors.primary} />
                        <Text style={[{ color: colors.primary }, uiStyles.tabLabel]}>Save as video</Text>
                      </TouchableOpacity>
                      <Text style={[{ color: colors.textMuted }, uiStyles.tabMeta]}>Made on this phone, offline. Saved to Movies/Atlas as an MP4.</Text>
                      {savedVideo && (
                        <View style={uiStyles.topSmall}>
                          <Text style={[{ color: colors.text }, uiStyles.body]}>Saved: {savedVideo.name}</Text>
                          <View style={uiStyles.toolRow}>
                            <TouchableOpacity onPress={() => { shareVideo(savedVideo.uri).catch(() => Alert.alert('Could not share the video')); }} style={uiStyles.mrWide} accessibilityRole="button" accessibilityLabel="Share saved video">
                              <Text style={[{ color: colors.primary }, uiStyles.body]}>Share</Text>
                            </TouchableOpacity>
                            <TouchableOpacity onPress={() => { openVideo(savedVideo.uri).catch(() => Alert.alert('No video player found')); }} style={uiStyles.touchTarget} accessibilityRole="button" accessibilityLabel="Play saved video">
                              <Text style={[{ color: colors.primary }, uiStyles.body]}>Play</Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      )}
                    </View>
                  )}
                </View>
              )}
              {(playing !== null ? [v.slides[playing]] : v.slides).map((s, i) => (
                <View key={i} style={[card, [{ minHeight: playing !== null ? Math.min(420, width * 0.7) : undefined }, uiStyles.center, { backgroundColor: playing !== null ? BACKGROUNDCOLOR_0F172A : colors.surface }]]}>
                  <Text style={[{ color: playing !== null ? COLOR_FFF : colors.text, fontSize: playing !== null ? FONTSIZE_26 : FONTSIZE_18 }, uiStyles.textRegular]}>{s.title}</Text>
                  {s.bullets.map((b, j) => <Text key={j} style={[{ color: playing !== null ? COLOR_CBD5E1 : colors.textSecondary, fontSize: playing !== null ? FONTSIZE_19 : FONTSIZE_15 }, uiStyles.mtSmallGap]}>• {b}</Text>)}
                  <SourceChips nums={s.src} sources={v.sources} onOpen={openSource} colors={colors} />
                </View>
              ))}
            </View>
          )}
        </ScrollView>
        {sourceModal}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[uiStyles.flexOne, { backgroundColor: colors.background }]} edges={['top']}>
      {header(project?.name ? `Study: ${project.name}` : 'Study', () => navigation.goBack())}
      <ScrollView contentContainerStyle={uiStyles.pageContent} keyboardShouldPersistTaps="handled">
        <Text style={[{ color: colors.textSecondary }, uiStyles.hint]}>
          Made from this project's documents by the AI on your phone. Every answer, card and question shows [numbers] - tap one to read the exact passage it came from.
        </Text>
        <TextInput value={topic} onChangeText={setTopic} placeholder="Topic or question (optional): e.g. treating burns"
          accessibilityLabel="Topic or question (optional)"
          placeholderTextColor={colors.textMuted} style={[{ backgroundColor: colors.surface, color: colors.text }, uiStyles.textArea]} />
        <TouchableOpacity onPress={() => run('answer')} disabled={!!busy} accessibilityRole="button" accessibilityLabel="Ask with sources" accessibilityState={{ disabled: !!busy, busy: busy === 'Answering' }} style={[{ backgroundColor: colors.primary }, uiStyles.centerButton]}>
          <Text style={uiStyles.centerButtonText}>{busy === 'Answering' ? 'Answering…' : 'Ask with sources'}</Text>
        </TouchableOpacity>
        <View style={uiStyles.gridRow}>
          {KINDS.filter(k => learningEnabled || !['quiz','podcast','crossword','wordsearch','match','practice','plan','rubric'].includes(k.kind)).map((k) => (
            <View key={k.kind} style={[{ width: width >= 700 ? WIDTH_33_3 : WIDTH_50 }, uiStyles.gridCell]}>
              <TouchableOpacity disabled={!!busy} onPress={() => run(k.kind)} style={[card, uiStyles.gridCard]} testID={`study-kind-${k.kind}`} accessibilityRole="button" accessibilityLabel={`${k.label}. ${k.desc}`} accessibilityState={{ disabled: !!busy, busy: busy === k.label }}>
                <Icon name={k.icon} size={20} color={colors.primary} />
                <Text style={[{ color: colors.text }, uiStyles.gridTitle]}>{busy === k.label ? 'Making…' : k.label}</Text>
                <Text style={[{ color: colors.textSecondary }, uiStyles.small]}>{k.desc}</Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>
        {learningEnabled && (
          <View>
            <Text style={[{ color: colors.text }, uiStyles.sectionTitle]}>Learning games</Text>
            <Text style={[{ color: colors.textSecondary }, uiStyles.sectionHint]}>Every game is made from this project's documents (type a topic above to focus it). What you get wrong comes back in Review.</Text>
            <View style={[card, uiStyles.rowCenter]}>
              <Icon name="calendar" size={18} color={colors.primary} />
              <Text style={[{ color: colors.text }, uiStyles.rowText]}>
                Today: {dueCount} card{dueCount === 1 ? '' : 's'} due · streak {streak} day{streak === 1 ? '' : 's'}
              </Text>
            </View>
            <View style={uiStyles.gridWrap}>
              {PROJECT_GAMES.map((g) => (
                <View key={g.type} style={[{ width: width >= 700 ? WIDTH_33_3 : WIDTH_50 }, uiStyles.gridCell]}>
                  <TouchableOpacity disabled={!!busy} onPress={() => runGame(g.type)} accessibilityRole="button" accessibilityLabel={`${g.label}. ${g.desc}`} accessibilityState={{ disabled: !!busy, busy: busy === g.label }} style={[card, uiStyles.gridCard]}>
                    <Icon name={g.icon} size={20} color={colors.primary} />
                    <Text style={[{ color: colors.text }, uiStyles.gridTitle]}>{busy === g.label ? 'Making…' : g.label}</Text>
                    <Text style={[{ color: colors.textSecondary }, uiStyles.small]}>{g.desc}</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          </View>
        )}
        {!learningEnabled && <TouchableOpacity onPress={() => navigation.navigate('ProjectEdit', { projectId })} accessibilityRole="button" accessibilityLabel="Open project settings to turn on Learning Activities" style={[uiStyles.gridButton, { backgroundColor: colors.surface }, uiStyles.topSmall]}>
          <Text style={[{ color: colors.text }, uiStyles.textRegularAlt]}>Learning activities are off for this project</Text>
          <Text style={[{ color: colors.textSecondary }, uiStyles.small]}>Turn on Learning Activities in Project Settings to make source-based games, quizzes and podcasts from this project.</Text>
          <Text style={[{ color: colors.primary }, uiStyles.mtSmallGap]}>Open project settings</Text>
        </TouchableOpacity>}
        {busy && <Text style={[{ color: colors.textSecondary }, uiStyles.topSmall]}>{/\.\.\.$/.test(busy) ? busy : 'Working on it'} - this can take a few minutes on a phone.</Text>}
        {busy && /^(Planning|Writing part)/.test(busy) && (
          <TouchableOpacity onPress={() => { stopEpisode.current = true; }} accessibilityRole="button" accessibilityLabel="Stop and keep what is written" style={uiStyles.buttonLeft}>
            <Text style={[{ color: colors.primary }, uiStyles.body]}>Stop and keep what is written</Text>
          </TouchableOpacity>
        )}
        {saved.length > 0 && <Text style={[{ color: colors.text }, uiStyles.sectionHeading]}>Saved</Text>}
        {saved.map((r) => {
          const savedTitle = r.title || `${KINDS.find((k) => k.kind === r.kind)?.label || 'Answer'}${r.topic ? ': '.concat(String(r.topic)) : ''}`;
          return (
            <View key={r.createdAt} style={[card, uiStyles.rowCenter]}>
              <TouchableOpacity style={[uiStyles.rowCenter, uiStyles.flexOne, uiStyles.touchTarget]} onPress={() => { setFlipped({}); setPicked({}); setResumeAt(0); setView(r); }} testID={`saved-study-${r.createdAt}`} accessibilityRole="button" accessibilityLabel={`Open ${savedTitle}`}>
                <Icon name={(r.kind === 'game' ? PROJECT_GAMES.find((g) => g.type === r.game?.type)?.icon : KINDS.find((k) => k.kind === r.kind)?.icon) || 'message-circle'} size={18} color={colors.primary} />
                <View style={uiStyles.rowTextFlex}>
                  <Text style={[{ color: colors.text }, uiStyles.textRegularAlt]}>{savedTitle}</Text>
                  <Text style={[{ color: colors.textMuted }, uiStyles.small]}>{new Date(r.createdAt).toLocaleString()}</Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Delete ${savedTitle}`} onPress={() => remove(projectId, r.createdAt)} style={uiStyles.padTight}>
                <Icon name="trash-2" size={16} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
          );
        })}
      </ScrollView>
      {sourceModal}
      <Modal visible={podOpen} transparent animationType="slide" onRequestClose={() => setPodOpen(false)}>
        <View style={uiStyles.bottomSheetScrim}>
          <View style={[{ backgroundColor: colors.surface }, uiStyles.bottomSheet]}>
            <Text style={[{ color: colors.text }, uiStyles.sheetTitle]}>New podcast episode</Text>
            <ScrollView style={{ maxHeight: windowHeight * 0.6 }} keyboardShouldPersistTaps="handled">
              <PodcastOptionsForm value={pod} onChange={setPod} voiceCount={voices.length} tokensPerSecond={modelSpeed()} contextWarning={podcastContextWarning()} />
            </ScrollView>
            <View style={uiStyles.rowActions}>
              <TouchableOpacity onPress={() => setPodOpen(false)} style={[uiStyles.choiceButton, { borderColor: colors.border }, uiStyles.alignCenter]} accessibilityRole="button" accessibilityLabel="Cancel podcast">
                <Text style={{ color: colors.text }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={makeEpisode} testID="podcast-make" style={[uiStyles.choiceButtonPrimary, { backgroundColor: colors.primary }, uiStyles.alignCenter]} accessibilityRole="button" accessibilityLabel="Make episode" accessibilityState={{ disabled: !!busy, busy: !!busy }}>
                <Text style={uiStyles.primaryText}>Make episode</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const fmtTime = (t: number) => { const s = Math.max(0, Math.round(t)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** Player controls: play/pause, skip, a seek bar and elapsed / total time (times are estimates). */
const MediaBar: React.FC<{
  durations: number[]; playing: number | null; resumeAt: number; itemStart: number; colors: any;
  onPlay: (index: number) => void; onPause: () => void; label: string;
}> = ({ durations, playing, resumeAt, itemStart, colors, onPlay, onPause, label }) => {
  const [barW, setBarW] = useState(1);
  const total = durations.reduce((a, b) => a + b, 0);
  const idx = playing ?? resumeAt;
  const before = durations.slice(0, idx).reduce((a, b) => a + b, 0);
  const inItem = playing !== null ? Math.min(durations[idx] || 0, (Date.now() - itemStart) / 1000) : 0;
  const elapsed = Math.min(total, before + inItem);
  const seekTo = (x: number) => {
    const target = (Math.max(0, Math.min(barW, x)) / barW) * total;
    let acc = 0;
    for (let i = 0; i < durations.length; i++) { if (acc + durations[i] > target) { onPlay(i); return; } acc += durations[i]; }
    onPlay(durations.length - 1);
  };
  const btn = { padding: SPACE_10, minWidth: 48, minHeight: 48, alignItems: 'center' as const, justifyContent: 'center' as const };
  const backDisabled = idx <= 0 || !durations.length;
  const nextDisabled = idx >= durations.length - 1 || !durations.length;
  const playDisabled = !durations.length;
  return (
    <View style={[{ backgroundColor: colors.surface }, uiStyles.card]}>
      <View style={uiStyles.pager}>
        <TouchableOpacity style={btn} onPress={() => onPlay(Math.max(0, idx - 1))} disabled={backDisabled} accessibilityRole="button" accessibilityLabel="Previous part" accessibilityState={{ disabled: backDisabled }}><Icon name="skip-back" size={22} color={backDisabled ? colors.textMuted : colors.text} /></TouchableOpacity>
        <TouchableOpacity onPress={() => (playing !== null ? onPause() : onPlay(resumeAt))} disabled={playDisabled} accessibilityRole="button" accessibilityLabel={playing !== null ? 'Pause' : 'Play'} accessibilityState={{ disabled: playDisabled }}
          style={[uiStyles.pagerButton, { backgroundColor: colors.primary }, uiStyles.centerBoth]}>
          <Icon name={playing !== null ? 'pause' : 'play'} size={26} color={colors.background} />
        </TouchableOpacity>
        <TouchableOpacity style={btn} onPress={() => onPlay(Math.min(durations.length - 1, idx + 1))} disabled={nextDisabled} accessibilityRole="button" accessibilityLabel="Next part" accessibilityState={{ disabled: nextDisabled }}><Icon name="skip-forward" size={22} color={nextDisabled ? colors.textMuted : colors.text} /></TouchableOpacity>
      </View>
      <View
        onLayout={(e) => setBarW(e.nativeEvent.layout.width || 1)}
        onStartShouldSetResponder={() => true}
        onResponderRelease={(e) => seekTo(e.nativeEvent.locationX)}
        style={uiStyles.pagerLabel}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={`Seek ${label}`}
        accessibilityValue={{ text: `${fmtTime(elapsed)} of ${fmtTime(total)}` }}
      >
        <View pointerEvents="none" style={[uiStyles.bar, { backgroundColor: colors.border }, uiStyles.overflowHidden]}>
          <View style={[{ width: `${total ? (elapsed / total) * 100 : 0}%` }, uiStyles.progressTrack, { backgroundColor: colors.primary }]} />
        </View>
        <View pointerEvents="none" style={[uiStyles.progressThumb, { left: Math.max(0, (total ? elapsed / total : 0) * barW - 8) }, uiStyles.dot, { backgroundColor: colors.primary }]} />
      </View>
      <View style={uiStyles.spreadRow}>
        <Text style={[{ color: colors.textMuted }, uiStyles.small]}>{fmtTime(elapsed)}</Text>
        <Text style={[{ color: colors.textMuted }, uiStyles.small]}>{label} · part {Math.min(idx + 1, durations.length)} of {durations.length}</Text>
        <Text style={[{ color: colors.textMuted }, uiStyles.small]}>{fmtTime(total)}</Text>
      </View>
    </View>
  );
};

const jumpStyles = StyleSheet.create({ row: { marginBottom: SPACE_10 }, count: { ...TYPOGRAPHY.meta, marginBottom: SPACING.xs }, chip: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, borderRadius: 16, marginRight: SPACING.sm, minHeight: 48, justifyContent: 'center' }, text: { fontSize: FONT_SIZE.compact } });

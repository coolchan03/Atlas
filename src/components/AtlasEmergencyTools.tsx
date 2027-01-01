/**
 * Emergency-mode tools (work with no model and no internet): survival drills,
 * survival picture quiz, phrase practice, SOS / Morse signal, daylight left,
 * and preparedness checklists.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Image, Modal, NativeModules, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { DRILLS, type Drill } from '../survival/drills';
import { SURVIVAL_CHAPTERS } from '../survival/content';
import { SURVIVAL_IMAGES } from '../survival/images';
import { PHRASES_EN, PHRASE_LANGUAGES } from '../phrases/data';
import { speakIn, stop } from '../atlasVoice/tts';
import { toMorse } from '../atlasTools/morse';
import { browserTimers, morseSteps, playSignal, SignalOutput, torchOutput, toneOutput } from '../atlasTools/morseOutput';
import { formatDuration, sunTimes } from '../atlasTools/sun';
import { expiringSoon, useChecklists } from '../atlasTools/checklists';
import { shuffle } from '../study/games/logic';
import { HUE, ON_COLOR } from '../design/hues';
import { SPACING, FONT_SIZE, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';

const BORDERWIDTH_0 = 0;
const BORDERWIDTH_1 = 1;
const OPACITY_0_5 = 0.5;
const OPACITY_1 = 1;
const COLOR_FFF = ON_COLOR;
const BACKGROUNDCOLOR_16A34A33 = HUE.green600Soft;
const BACKGROUNDCOLOR_DC262633 = HUE.red600Soft;
const BACKGROUNDCOLOR_FFF = HUE.white;
const BORDERCOLOR_16A34A = HUE.green600;
const BACKGROUNDCOLOR_FFFFFF = HUE.white;
const BACKGROUNDCOLOR_000000 = HUE.black;
const COLOR_000 = HUE.black;
const COLOR_888 = HUE.gray400;
const BACKGROUNDCOLOR_CA8A0433 = HUE.yellow600Soft;
const TEXTDECORATIONLINE_LINE_THROUGH = 'line-through';
const TEXTDECORATIONLINE_NONE = 'none';
const uiStyles = StyleSheet.create({
  fill: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', padding: SPACING.md, borderBottomWidth: 1 },
  backButton: { padding: SPACING.sm, minWidth: SIZES.touchTarget, minHeight: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { ...TYPOGRAPHY.h2, marginLeft: 6 },
  content: { padding: SPACING.lg, paddingBottom: 80, width: '100%', maxWidth: 820, alignSelf: 'center' },
  menuRow: { flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 12, minHeight: SIZES.touchTarget },
  menuRowSpacing: { marginBottom: 10 },
  menuText: { marginLeft: SPACING.md, flex: 1 },
  itemTitle: { fontSize: FONT_SIZE.section, fontWeight: '400' },
  itemDesc: { fontSize: FONT_SIZE.compact },
  button: { padding: 13, borderRadius: 10, marginVertical: 5, minHeight: 48, justifyContent: 'center' },
  buttonLabel: { textAlign: 'center', fontWeight: '400' },
  gapBottom: { marginBottom: SPACING.sm },
  listRow: { flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 10 },
  listRowTitle: { fontSize: FONT_SIZE.subtitle, marginLeft: 10 },
  resultTitle: { fontSize: FONT_SIZE.display, fontWeight: '400' },
  resultNote: { marginVertical: 6 },
  questionText: { fontSize: FONT_SIZE.title, lineHeight: 26, marginBottom: 10 },
  choiceBox: { padding: 14, borderRadius: 10, borderWidth: 1 },
  choiceText: { fontSize: FONT_SIZE.subtitle },
  feedbackBox: { padding: 14, borderRadius: 10 },
  feedbackTitle: { fontWeight: '400', fontSize: FONT_SIZE.section },
  feedbackWhy: { marginTop: SPACING.xs, lineHeight: 22 },
  feedbackSource: { marginTop: SPACING.xs, fontSize: FONT_SIZE.small },
  figureBox: { backgroundColor: BACKGROUNDCOLOR_FFF, borderRadius: 10, padding: SPACING.sm, marginVertical: SPACING.sm, alignItems: 'center' },
  figureImage: { width: '100%', height: 240 },
  figurePrompt: { fontWeight: '400', marginBottom: SPACING.xs },
  optionBox: { padding: SPACING.md, borderRadius: 10, borderWidth: 1, marginVertical: SPACING.xs },
  optionNote: { marginTop: SPACING.xs },
  languageChip: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, borderRadius: 16, marginRight: 6, minHeight: SIZES.touchTarget, justifyContent: 'center' },
  rowGap: { flexDirection: 'row', gap: SPACING.sm },
  modeChip: { padding: SPACING.sm, borderRadius: 8, minHeight: SIZES.touchTarget, justifyContent: 'center' },
  revealedPhrase: { fontSize: FONT_SIZE.heading, fontWeight: '400', marginVertical: 6 },
  phrasePrompt: { fontSize: FONT_SIZE.heading, fontWeight: '400' },
  phraseHint: { marginBottom: 6 },
  footnote: { fontSize: FONT_SIZE.small, marginTop: SPACING.sm },
  signalScreen: { height: 520, borderRadius: 16 },
  signalScreenInner: { justifyContent: 'flex-end', alignItems: 'center', padding: SPACING.lg },
  signalInput: { borderRadius: 10, padding: SPACING.md, fontSize: FONT_SIZE.title, letterSpacing: 2 },
  checkRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: SPACING.sm, minHeight: SIZES.touchTarget },
  checkLabel: { marginLeft: SPACING.sm },
  smallText: { fontSize: FONT_SIZE.small },
  daylightTitle: { fontSize: FONT_SIZE.title },
  daylightCountdown: { fontSize: FONT_SIZE.displayXl, fontWeight: '400', marginVertical: 10 },
  daylightNote: { lineHeight: 21 },
  daylightSource: { fontSize: FONT_SIZE.small, marginTop: 10 },
  expiryBanner: { padding: SPACING.md, borderRadius: 10, backgroundColor: BACKGROUNDCOLOR_CA8A0433, marginBottom: SPACING.sm },
  strongText: { fontWeight: '400' },
  checklistRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1 },
  checklistMain: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  checklistText: { marginLeft: 10, flex: 1 },
  iconButton: { minWidth: SIZES.touchTarget, minHeight: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center' },
  textButton: { minHeight: SIZES.touchTarget, justifyContent: 'center', paddingHorizontal: SPACING.xs },
  expiryEditRow: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.sm, alignItems: 'center' },
  inlineInput: { borderRadius: 8, padding: 10 },
  addItemRow: { flexDirection: 'row', gap: SPACING.sm, marginTop: 10, alignItems: 'center' },
});



type Tool = 'menu' | 'drills' | 'pictures' | 'phrases' | 'signal' | 'daylight' | 'checklists';
const TOOLS: { id: Exclude<Tool, 'menu'>; title: string; desc: string; icon: string }[] = [
  { id: 'drills', title: 'Survival drills', desc: 'What would you do? Scenarios checked against the emergency cards', icon: 'target' },
  { id: 'signal', title: 'SOS signal', desc: 'Flash SOS or any message in Morse with the screen or flashlight', icon: 'zap' },
  { id: 'daylight', title: 'Daylight left', desc: 'Sunrise and sunset from GPS, with a turn-back time', icon: 'sunset' },
  { id: 'checklists', title: 'Kit checklists', desc: 'Go-bag, 72-hour, car and first-aid kits with expiry dates', icon: 'check-square' },
  { id: 'pictures', title: 'Survival picture quiz', desc: 'Name the figures from the Survival Manual', icon: 'image' },
  { id: 'phrases', title: 'Phrase practice', desc: 'Listen and recall emergency phrases in other languages', icon: 'globe' },
];

export function AtlasEmergencyTools({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const [tool, setTool] = useState<Tool>('menu');
  const close = () => { stop(); setTool('menu'); onClose(); };
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={() => (tool === 'menu' ? close() : setTool('menu'))}>
      <SafeAreaView style={[uiStyles.fill, { backgroundColor: colors.background }]}>
        <View style={[uiStyles.header, { borderBottomColor: colors.border }]}>
          <TouchableOpacity onPress={() => (tool === 'menu' ? close() : setTool('menu'))} accessibilityRole="button" accessibilityLabel="Back" style={uiStyles.backButton}>
            <Icon name="arrow-left" size={22} color={colors.text} />
          </TouchableOpacity>
          <Text accessibilityRole="header" style={[{ color: colors.text }, uiStyles.headerTitle]}>{tool === 'menu' ? 'Emergency tools' : TOOLS.find((t) => t.id === tool)?.title}</Text>
        </View>
        <ScrollView contentContainerStyle={uiStyles.content} keyboardShouldPersistTaps="handled">
          {tool === 'menu' && TOOLS.map((t) => (
            <TouchableOpacity key={t.id} onPress={() => setTool(t.id)} accessibilityRole="button" accessibilityLabel={`${t.title}. ${t.desc}`} style={[uiStyles.menuRow, { backgroundColor: colors.surface }, uiStyles.menuRowSpacing]}>
              <Icon name={t.icon} size={22} color={colors.primary} />
              <View style={uiStyles.menuText}>
                <Text style={[{ color: colors.text }, uiStyles.itemTitle]}>{t.title}</Text>
                <Text style={[{ color: colors.textSecondary }, uiStyles.itemDesc]}>{t.desc}</Text>
              </View>
            </TouchableOpacity>
          ))}
          {tool === 'drills' && <Drills />}
          {tool === 'pictures' && <PictureQuiz />}
          {tool === 'phrases' && <PhrasePractice />}
          {tool === 'signal' && <SignalTool />}
          {tool === 'daylight' && <Daylight />}
          {tool === 'checklists' && <Checklists />}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function Btn({ label, onPress, primary = true, disabled }: { label: string; onPress: () => void; primary?: boolean; disabled?: boolean }) {
  const { colors } = useTheme();
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }}
      style={[uiStyles.button, { backgroundColor: primary ? colors.primary : colors.surface, borderWidth: primary ? BORDERWIDTH_0 : BORDERWIDTH_1, borderColor: colors.border, opacity: disabled ? OPACITY_0_5 : OPACITY_1 }]}>
      <Text style={[{ color: primary ? COLOR_FFF : colors.text }, uiStyles.buttonLabel]}>{label}</Text>
    </TouchableOpacity>
  );
}

// ----------------------------------------------------------------- survival drills
function Drills() {
  const { colors } = useTheme();
  const [drill, setDrill] = useState<Drill | null>(null);
  const [node, setNode] = useState('');
  const [feedback, setFeedback] = useState<{ good: boolean; why: string; card: string; next: string | null } | null>(null);
  const [score, setScore] = useState({ good: 0, total: 0 });
  if (!drill) {
    return (
      <View>
        <Text style={[{ color: colors.textSecondary }, uiStyles.gapBottom]}>Practise the right first steps before you need them. Every answer names the emergency card it comes from.</Text>
        {DRILLS.map((d) => (
          <TouchableOpacity key={d.id} onPress={() => { setDrill(d); setNode(d.start); setFeedback(null); setScore({ good: 0, total: 0 }); }} accessibilityRole="button" accessibilityLabel={`Start drill: ${d.title}`} style={[uiStyles.listRow, { backgroundColor: colors.surface }, uiStyles.gapBottom]}>
            <Icon name={d.icon} size={20} color={colors.primary} />
            <Text style={[{ color: colors.text }, uiStyles.listRowTitle]}>{d.title}</Text>
          </TouchableOpacity>
        ))}
      </View>
    );
  }
  const current = drill.nodes[node];
  if (!current) {
    return (
      <View>
        <Text accessibilityRole="header" style={[{ color: colors.text }, uiStyles.resultTitle]}>{score.good === score.total ? 'Well done.' : 'Drill finished'}</Text>
        <Text style={[{ color: colors.textSecondary }, uiStyles.resultNote]}>{score.good} of {score.total} best choices. Read the matching emergency cards to lock it in.</Text>
        <Btn label="Try it again" onPress={() => { setNode(drill.start); setScore({ good: 0, total: 0 }); }} />
        <Btn label="Other drills" primary={false} onPress={() => setDrill(null)} />
      </View>
    );
  }
  return (
    <View>
      <Text style={[{ color: colors.text }, uiStyles.questionText]}>{current.text}</Text>
      {!feedback ? current.choices.map((c, i) => (
        <TouchableOpacity key={i} onPress={() => { setFeedback({ good: c.good, why: c.why, card: c.card, next: c.next }); setScore((s) => ({ good: s.good + (c.good ? 1 : 0), total: s.total + 1 })); }} accessibilityRole="button" accessibilityLabel={c.text}
          style={[uiStyles.choiceBox, { borderColor: colors.border, backgroundColor: colors.surface }, uiStyles.gapBottom]}>
          <Text style={[{ color: colors.text }, uiStyles.choiceText]}>{c.text}</Text>
        </TouchableOpacity>
      )) : (
        <View accessibilityLiveRegion="polite" style={[uiStyles.feedbackBox, { backgroundColor: feedback.good ? BACKGROUNDCOLOR_16A34A33 : BACKGROUNDCOLOR_DC262633 }]}>
          <Text style={[{ color: colors.text }, uiStyles.feedbackTitle]}>{feedback.good ? 'Good call' : 'Not the best choice'}</Text>
          <Text style={[{ color: colors.text }, uiStyles.feedbackWhy]}>{feedback.why}</Text>
          <Text style={[{ color: colors.textMuted }, uiStyles.feedbackSource]}>From emergency card {feedback.card}</Text>
          <Btn label="Continue" onPress={() => { setNode(feedback.next ?? '__end'); setFeedback(null); }} />
        </View>
      )}
    </View>
  );
}

// ----------------------------------------------------------------- survival picture quiz
interface Figure { title: string; file: string; chapter: string }
function allFigures(): Figure[] {
  const out: Figure[] = [];
  const re = /!\[Figure [\d-]+\\?\.\s*([^\]]+)\]\((fig[\d-]+\.png)\)/g;
  for (const ch of SURVIVAL_CHAPTERS) {
    let m: RegExpExecArray | null;
    re.lastIndex = 0;
    while ((m = re.exec(ch.md))) {
      const title = m[1].replace(/\\/g, '').trim();
      if (SURVIVAL_IMAGES[m[2]] && title.length > 2 && !out.some((f) => f.title === title)) out.push({ title, file: m[2], chapter: ch.title });
    }
  }
  return out;
}
function PictureQuiz() {
  const { colors } = useTheme();
  const figures = useMemo(allFigures, []);
  const [round, setRound] = useState(() => shuffle(figures).slice(0, 10));
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const fig = round[i];
  const options = useMemo(() => (fig ? shuffle([fig.title, ...shuffle(figures.filter((f) => f.title !== fig.title)).slice(0, 3).map((f) => f.title)]) : []), [fig, figures]);
  if (figures.length < 4) return <Text style={{ color: colors.textSecondary }}>The Survival Manual pictures are not available in this build.</Text>;
  if (!fig) {
    return (
      <View>
        <Text accessibilityRole="header" style={[{ color: colors.text }, uiStyles.resultTitle]}>{score} / {round.length}</Text>
        <Btn label="New round" onPress={() => { setRound(shuffle(figures).slice(0, 10)); setI(0); setScore(0); setPicked(null); }} />
      </View>
    );
  }
  return (
    <View>
      <Text style={{ color: colors.textSecondary }}>Picture {i + 1} of {round.length} · score {score}</Text>
      <View style={uiStyles.figureBox}>
        <Image source={SURVIVAL_IMAGES[fig.file]} style={uiStyles.figureImage} resizeMode="contain" accessibilityRole="image" accessibilityLabel="Survival Manual figure" />
      </View>
      <Text style={[{ color: colors.text }, uiStyles.figurePrompt]}>What does this figure show?</Text>
      {options.map((o) => {
        const state = picked === null ? null : o === fig.title ? 'right' : o === picked ? 'wrong' : null;
        return (
          <TouchableOpacity key={o} disabled={picked !== null} onPress={() => { setPicked(o); if (o === fig.title) setScore((s) => s + 1); }} accessibilityRole="button" accessibilityLabel={o} accessibilityState={{ disabled: picked !== null, selected: picked === o }}
            style={[uiStyles.optionBox, { borderColor: state === 'right' ? BORDERCOLOR_16A34A : state === 'wrong' ? HUE.red600 : colors.border, backgroundColor: state === 'right' ? BACKGROUNDCOLOR_16A34A33 : state === 'wrong' ? HUE.red600Soft : colors.surface }]}>
            <Text style={{ color: colors.text }}>{o}</Text>
          </TouchableOpacity>
        );
      })}
      {picked !== null && (
        <View>
          <Text style={[{ color: colors.textSecondary }, uiStyles.optionNote]}>From the chapter “{fig.chapter}”.</Text>
          <Btn label="Next picture" onPress={() => { setPicked(null); setI((x) => x + 1); }} />
        </View>
      )}
    </View>
  );
}

// ----------------------------------------------------------------- phrase practice
function PhrasePractice() {
  const { colors } = useTheme();
  const [lang, setLang] = useState(PHRASE_LANGUAGES[0]);
  const [mode, setMode] = useState<'listen' | 'recall'>('listen');
  const [order, setOrder] = useState(() => shuffle(PHRASES_EN.map((_, k) => k)));
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [shown, setShown] = useState(false);
  const [score, setScore] = useState(0);
  const idx = order[i % order.length];
  const phrase = lang.phrases[idx];
  const options = useMemo(() => shuffle([idx, ...shuffle(PHRASES_EN.map((_, k) => k).filter((k) => k !== idx)).slice(0, 3)]), [idx]);
  useEffect(() => () => stop(), []);
  const say = () => phrase && speakIn(phrase[0], lang.code, { messageId: 'phrase-practice' });
  useEffect(() => { if (mode === 'listen') setTimeout(say, 300); }, [i, mode, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const next = () => { setPicked(null); setShown(false); setI((x) => x + 1); };
  return (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={uiStyles.gapBottom}>
        {PHRASE_LANGUAGES.map((l) => (
          <TouchableOpacity key={l.code} onPress={() => { setLang(l); setOrder(shuffle(PHRASES_EN.map((_, k) => k))); setI(0); setScore(0); setPicked(null); setShown(false); }} accessibilityRole="button" accessibilityLabel={`Practice in ${l.name}`} accessibilityState={{ selected: l.code === lang.code }}
            style={[uiStyles.languageChip, { backgroundColor: l.code === lang.code ? colors.primary : colors.surface }]}>
            <Text style={{ color: l.code === lang.code ? COLOR_FFF : colors.text }}>{l.name}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      <View style={uiStyles.rowGap}>
        {(['listen', 'recall'] as const).map((m) => (
          <TouchableOpacity key={m} onPress={() => { setMode(m); setPicked(null); setShown(false); }} accessibilityRole="button" accessibilityLabel={m === 'listen' ? 'Listen: pick the meaning' : 'Recall: say it yourself'} accessibilityState={{ selected: mode === m }} style={[uiStyles.modeChip, { backgroundColor: mode === m ? colors.primary : colors.surface }]}>
            <Text style={{ color: mode === m ? COLOR_FFF : colors.text }}>{m === 'listen' ? 'Listen: pick the meaning' : 'Recall: say it yourself'}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <Text style={[{ color: colors.textSecondary }, uiStyles.resultNote]}>Score {score} · phrase {i + 1}</Text>
      {mode === 'listen' ? (
        <View>
          <Btn label="Play again" primary={false} onPress={say} />
          {picked !== null && <Text style={[{ color: colors.text }, uiStyles.revealedPhrase]}>{phrase?.[0]}{phrase?.[1] ? `\n${phrase[1]}` : ''}</Text>}
          {options.map((k) => {
            const state = picked === null ? null : k === idx ? 'right' : k === picked ? 'wrong' : null;
            return (
              <TouchableOpacity key={k} disabled={picked !== null} onPress={() => { setPicked(k); if (k === idx) setScore((s) => s + 1); }} accessibilityRole="button" accessibilityLabel={PHRASES_EN[k]} accessibilityState={{ disabled: picked !== null, selected: picked === k }}
                style={[uiStyles.optionBox, { borderColor: state === 'right' ? BORDERCOLOR_16A34A : state === 'wrong' ? HUE.red600 : colors.border, backgroundColor: colors.surface }]}>
                <Text style={{ color: colors.text }}>{PHRASES_EN[k]}</Text>
              </TouchableOpacity>
            );
          })}
          {picked !== null && <Btn label="Next phrase" onPress={next} />}
        </View>
      ) : (
        <View>
          <Text style={[{ color: colors.text }, uiStyles.phrasePrompt]}>{PHRASES_EN[idx]}</Text>
          <Text style={[{ color: colors.textSecondary }, uiStyles.phraseHint]}>Say it in {lang.name} out loud, then check.</Text>
          {!shown ? <Btn label="Show and play" onPress={() => { setShown(true); say(); }} /> : (
            <View>
              <Text style={[{ color: colors.primary }, uiStyles.resultTitle]}>{phrase?.[0]}</Text>
              {!!phrase?.[1] && <Text style={{ color: colors.textSecondary }}>{phrase[1]}</Text>}
              <View style={uiStyles.rowGap}>
                <View style={uiStyles.fill}><Btn label="Missed it" primary={false} onPress={next} /></View>
                <View style={uiStyles.fill}><Btn label="Got it" onPress={() => { setScore((s) => s + 1); next(); }} /></View>
              </View>
            </View>
          )}
        </View>
      )}
      <Text style={[{ color: colors.textMuted }, uiStyles.footnote]}>Phrases were written by AI and not yet checked by native speakers.</Text>
    </View>
  );
}

// ----------------------------------------------------------------- SOS / Morse signal
const UNIT_MS = 220;
function SignalTool() {
  const { colors } = useTheme();
  const [text, setText] = useState('SOS');
  const [running, setRunning] = useState(false);
  const [lit, setLit] = useState(false);
  const [torch, setTorch] = useState(false);
  const [sound, setSound] = useState(false);
  const player = useRef<{ stop(): void } | null>(null);
  const device: any = NativeModules.AtlasDevice;
  const halt = () => {
    player.current?.stop();
    player.current = null;
    setRunning(false); setLit(false);
    device?.setKeepScreenOn?.(false)?.catch?.(() => undefined);
  };
  useEffect(() => () => { player.current?.stop(); player.current = null; }, []);
  const start = () => {
    const steps = morseSteps(text || 'SOS');
    if (!steps.length) return;
    const outputs: SignalOutput[] = [{ set: (on: boolean) => setLit(on), release: () => undefined }];
    if (torch && Platform.OS === 'android') {
      outputs.push(torchOutput((on) => { device?.setTorch?.(on)?.catch?.(() => undefined); }));
    }
    if (sound) outputs.push(toneOutput());
    setRunning(true);
    device?.setKeepScreenOn?.(true)?.catch?.(() => undefined);
    player.current = playSignal(steps, { outputs, timers: browserTimers, unitMs: UNIT_MS });
  };
  if (running) {
    return (
      <TouchableOpacity activeOpacity={1} onPress={halt} accessibilityRole="button" accessibilityLabel="Stop signalling"
        style={[uiStyles.signalScreen, { backgroundColor: lit ? BACKGROUNDCOLOR_FFFFFF : BACKGROUNDCOLOR_000000 }, uiStyles.signalScreenInner]}>
        <Text style={{ color: lit ? COLOR_000 : COLOR_888 }}>{toMorse(text)} · tap to stop</Text>
      </TouchableOpacity>
    );
  }
  return (
    <View>
      <Text style={[{ color: colors.textSecondary }, uiStyles.gapBottom]}>Flash a message in Morse code. At night a phone screen or flashlight can be seen from far away. Turn the screen brightness all the way up.</Text>
      <TextInput value={text} onChangeText={(v) => setText(v.toUpperCase().replace(/[^A-Z0-9 ]/g, '').slice(0, 30))} placeholder="SOS" placeholderTextColor={colors.textMuted} accessibilityLabel="Morse message"
        style={[{ color: colors.text, backgroundColor: colors.surface }, uiStyles.signalInput]} />
      <Text style={[{ color: colors.textMuted }, uiStyles.resultNote]}>{toMorse(text || 'SOS')}</Text>
      <TouchableOpacity onPress={() => setTorch((t) => !t)} accessibilityRole="switch" accessibilityLabel="Also flash the flashlight" accessibilityState={{ checked: torch }} style={uiStyles.checkRow}>
        <Icon name={torch ? 'check-square' : 'square'} size={20} color={colors.primary} />
        <Text style={[{ color: colors.text }, uiStyles.checkLabel]}>Also flash the flashlight</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={() => setSound((t) => !t)} accessibilityRole="switch" accessibilityLabel="Also play the tone" accessibilityState={{ checked: sound }} style={uiStyles.checkRow}>
        <Icon name={sound ? 'check-square' : 'square'} size={20} color={colors.primary} />
        <Text style={[{ color: colors.text }, uiStyles.checkLabel]}>Also play the tone</Text>
      </TouchableOpacity>
      <Btn label="Start signalling" onPress={start} />
      <Text style={[{ color: colors.textMuted }, uiStyles.smallText]}>SOS = ··· ––– ··· repeated. Also: 3 whistle blasts or 3 fires mean help (card S01).</Text>
    </View>
  );
}

// ----------------------------------------------------------------- daylight left
function Daylight() {
  const { colors } = useTheme();
  const fix = (() => { try { return require('../atlasMaps/maps').useMaps.getState().lastFix; } catch { return null; } })();
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  if (!fix) return <Text style={{ color: colors.textSecondary }}>No GPS position yet. Open Atlas → Maps once and allow location (works without internet), then come back.</Text>;
  const t = sunTimes(new Date(now), fix.lat, fix.lon);
  const fmt = (d: Date | null) => (d ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '—');
  const left = t.sunset ? t.sunset.getTime() - now : 0;
  return (
    <View>
      {t.polar ? <Text style={[{ color: colors.text }, uiStyles.daylightTitle]}>{t.polar === 'day' ? 'The sun does not set today here.' : 'The sun does not rise today here.'}</Text> : (
        <View>
          <Text style={[{ color: colors.text }, uiStyles.daylightTitle]}>Sunrise {fmt(t.sunrise)} · Sunset {fmt(t.sunset)}</Text>
          <Text style={[{ color: left > 0 ? colors.text : colors.error }, uiStyles.daylightCountdown]}>
            {left > 0 ? `${formatDuration(left)} of daylight left` : 'The sun has set'}
          </Text>
          {left > 0 && <Text style={[{ color: colors.textSecondary }, uiStyles.daylightNote]}>Turn back by {new Date(now + left / 2).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} if you need to return the way you came before dark (half the remaining daylight). Real dusk is darker under trees and in valleys.</Text>}
        </View>
      )}
      <Text style={[{ color: colors.textMuted }, uiStyles.daylightSource]}>From your last GPS fix ({fix.lat.toFixed(3)}, {fix.lon.toFixed(3)}), computed on the phone.</Text>
    </View>
  );
}

// ----------------------------------------------------------------- checklists
function Checklists() {
  const { colors } = useTheme();
  const lists = useChecklists((s) => s.lists);
  const { toggle, setExpiry, add, remove, reset } = useChecklists.getState();
  const [open, setOpen] = useState(lists[0]?.id);
  const [newItem, setNewItem] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [expiryText, setExpiryText] = useState('');
  const soon = expiringSoon(lists);
  const list = lists.find((l) => l.id === open) ?? lists[0];
  return (
    <View>
      {soon.length > 0 && (
        <View style={uiStyles.expiryBanner}>
          <Text style={[{ color: colors.text }, uiStyles.strongText]}>Expiring soon</Text>
          {soon.map(({ list: l, item }) => <Text key={item.id} style={{ color: colors.text }}>• {item.text} ({l}): {item.expires}</Text>)}
        </View>
      )}
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {lists.map((l) => {
          const done = l.items.filter((i) => i.done).length;
          return (
            <TouchableOpacity key={l.id} onPress={() => setOpen(l.id)} accessibilityRole="button" accessibilityLabel={`${l.title} checklist, ${done} of ${l.items.length} done`} accessibilityState={{ selected: l.id === list.id }} style={[uiStyles.languageChip, { backgroundColor: l.id === list.id ? colors.primary : colors.surface }]}>
              <Text style={{ color: l.id === list.id ? COLOR_FFF : colors.text }}>{l.title} {done}/{l.items.length}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
      {list.items.map((it) => (
        <View key={it.id} style={[uiStyles.checklistRow, { borderBottomColor: colors.border }]}>
          <TouchableOpacity onPress={() => toggle(list.id, it.id)} accessibilityRole="checkbox" accessibilityState={{ checked: it.done }} accessibilityLabel={it.text} style={uiStyles.checklistMain}>
            <Icon name={it.done ? 'check-square' : 'square'} size={20} color={colors.primary} />
            <View style={uiStyles.checklistText}>
              <Text style={{ color: colors.text, textDecorationLine: it.done ? TEXTDECORATIONLINE_LINE_THROUGH : TEXTDECORATIONLINE_NONE }}>{it.text}</Text>
              {!!it.expires && <Text style={[{ color: colors.textMuted }, uiStyles.smallText]}>Expires {it.expires}</Text>}
            </View>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => { setEditing(it.id); setExpiryText(it.expires ?? ''); }} accessibilityRole="button" accessibilityLabel={`Set expiry for ${it.text}`} style={uiStyles.iconButton}><Icon name="calendar" size={16} color={colors.textMuted} /></TouchableOpacity>
          <TouchableOpacity onPress={() => remove(list.id, it.id)} accessibilityRole="button" accessibilityLabel={`Remove ${it.text}`} style={uiStyles.iconButton}><Icon name="x" size={16} color={colors.textMuted} /></TouchableOpacity>
        </View>
      ))}
      {editing && (
        <View style={uiStyles.expiryEditRow}>
          <TextInput value={expiryText} onChangeText={setExpiryText} placeholder="Expiry date YYYY-MM-DD" placeholderTextColor={colors.textMuted} accessibilityLabel={`Expiry date for ${list.items.find((item) => item.id === editing)?.text ?? 'item'}`} style={[uiStyles.fill, { color: colors.text, backgroundColor: colors.surface }, uiStyles.inlineInput]} />
          <TouchableOpacity onPress={() => { if (!expiryText || /^\d{4}-\d{2}-\d{2}$/.test(expiryText)) { setExpiry(list.id, editing, expiryText); setEditing(null); } }} accessibilityRole="button" accessibilityLabel="Save expiry date" style={uiStyles.textButton}><Text style={[{ color: colors.primary }, uiStyles.strongText]}>Save</Text></TouchableOpacity>
        </View>
      )}
      <View style={uiStyles.addItemRow}>
        <TextInput value={newItem} onChangeText={setNewItem} placeholder="Add an item" placeholderTextColor={colors.textMuted} accessibilityLabel="New checklist item" style={[uiStyles.fill, { color: colors.text, backgroundColor: colors.surface }, uiStyles.inlineInput]} />
        <TouchableOpacity onPress={() => { if (newItem.trim()) { add(list.id, newItem.trim()); setNewItem(''); } }} disabled={!newItem.trim()} accessibilityRole="button" accessibilityLabel="Add checklist item" accessibilityState={{ disabled: !newItem.trim() }} style={uiStyles.textButton}><Text style={[{ color: colors.primary }, uiStyles.strongText]}>Add</Text></TouchableOpacity>
      </View>
      <Btn label="Untick all (repack)" primary={false} onPress={() => reset(list.id)} />
    </View>
  );
}

/** Games that talk with you, grounded in the project: teach it back, Socratic tutor, explain at my level, mnemonics, memory palace, concept map. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, ActivityIndicator, ScrollView, Text, TextInput, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import Svg, { Line, Rect, Text as SvgText, G } from 'react-native-svg';
import Icon from 'react-native-vector-icons/Feather';
import { MarkdownText } from '../MarkdownText';
import {
  explainAtLevel, gradeExplanation, LEVELS, makeMnemonics, tutorTurn,
  type ConceptMap, type PalaceStation,
} from '../../study/games/generate';
import { acronymMatches, layoutConceptMap, similarity } from '../../study/games/logic';
import { useStudyStore } from '../../study/engine';
import type { LearningTerm } from '../../study/learningGames';
import { Banner, BAD, Card, Choice, Finished, GameButton, GOOD, SourceLinks, Title, useGameColors, useRecord, type GameProps } from './kit';
import { ErrorState } from '../ErrorState';
import { HUE, ON_COLOR } from '../../design/hues';
import { FONT_SIZE, SPACING } from '../../constants';

const COLOR_FFF = ON_COLOR;
const ALIGNSELF_FLEX_END = 'flex-end';
const ALIGNSELF_FLEX_START = 'flex-start';
const uiStyles = StyleSheet.create({
  busyRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, marginVertical: 10 },
  conceptWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  conceptChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14 },
  explainInput: { borderRadius: 10, padding: SPACING.md, minHeight: 130, textAlignVertical: 'top' },
  followUpNote: { marginTop: 6 },
  chatScroll: { maxHeight: 420 },
  chatBubble: { maxWidth: '88%' },
  chatBubblePad: { borderRadius: 12, padding: 10, marginVertical: SPACING.xs },
  rowCentered: { flexDirection: 'row', gap: SPACING.sm, alignItems: 'center' },
  flexOne: { flex: 1 },
  chatInput: { borderRadius: 10, padding: SPACING.md },
  levelRow: { flexDirection: 'row', gap: SPACING.xs, marginVertical: 6 },
  levelButton: { flex: 1, paddingVertical: 10, borderRadius: 8 },
  centered: { alignItems: 'center' },
  levelText: { fontSize: FONT_SIZE.caption, textAlign: 'center' },
  listInput: { borderRadius: 10, padding: SPACING.md, minHeight: 100, textAlignVertical: 'top' },
  mnemonicItems: { fontSize: FONT_SIZE.small },
  acronymText: { fontSize: FONT_SIZE.display, fontWeight: '400', letterSpacing: 2 },
  mnemonicLine: { marginTop: SPACING.xs },
  rhymeNote: { marginTop: SPACING.xs, fontStyle: 'italic' },
  palaceTerm: { fontSize: FONT_SIZE.display, fontWeight: '400', marginVertical: 6 },
  palaceImage: { fontSize: FONT_SIZE.subtitle, lineHeight: 23 },
  palaceQuestion: { fontSize: FONT_SIZE.subtitle, marginVertical: 6 },
  termInput: { borderRadius: 8, padding: SPACING.md },
  checkedResult: { fontWeight: '400', marginTop: 6 },
  modeRow: { flexDirection: 'row', gap: SPACING.sm },
  mapSvg: { alignSelf: 'center' },
  mapSvgRound: { borderRadius: 12 },
  quizPrompt: { fontSize: FONT_SIZE.title },
  quizLink: { fontWeight: '400' },
});


const Busy = ({ label }: { label: string }) => {
  const colors = useGameColors();
  return <View style={uiStyles.busyRow}><ActivityIndicator color={colors.primary} /><Text style={{ color: colors.textSecondary }}>{label}</Text></View>;
};

// ----------------------------------------------------------------- Feynman: teach it back
export function FeynmanGame({ result, projectId, onOpenSource }: GameProps) {
  const colors = useGameColors();
  const concepts: string[] = result.game?.data?.concepts ?? [];
  const terms: LearningTerm[] = result.game?.data?.terms ?? [];
  const [concept, setConcept] = useState(concepts[0] ?? result.topic);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [grade, setGrade] = useState<Awaited<ReturnType<typeof gradeExplanation>> | null>(null);
  const [error, setError] = useState('');
  const record = useRecord(projectId);
  const submit = async () => {
    setBusy(true); setError('');
    try {
      const g = await gradeExplanation(result.sources, concept, text);
      setGrade(g);
      const t = terms.find((x) => x.answer === concept);
      if (t) record({ prompt: t.clue, answer: t.answer, src: t.src }, g.score >= 7);
    } catch (e: any) { setError(String(e?.message || e)); }
    finally { setBusy(false); }
  };
  return (
    <View>
      <Banner>Explain the idea in your own words, as if teaching a friend. You can type, or use the keyboard's microphone. The AI checks it against your documents.</Banner>
      <View style={uiStyles.conceptWrap}>
        {concepts.slice(0, 10).map((c) => (
          <TouchableOpacity key={c} onPress={() => { setConcept(c); setGrade(null); setText(''); }} accessibilityRole="button" accessibilityLabel={`Explain ${c}`} accessibilityState={{ selected: concept === c }} style={[uiStyles.conceptChip, { backgroundColor: concept === c ? colors.primary : colors.surface }]}>
            <Text style={{ color: concept === c ? COLOR_FFF : colors.text }}>{c}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <Title>Explain: {concept}</Title>
      <TextInput value={text} onChangeText={setText} multiline placeholder="Start explaining..." placeholderTextColor={colors.textMuted} accessibilityLabel={`Your explanation of ${concept}`}
        style={[{ color: colors.text, backgroundColor: colors.surface }, uiStyles.explainInput]} />
      <GameButton label={busy ? 'Checking…' : 'Check my explanation'} disabled={busy || text.trim().split(/\s+/).length < 8} onPress={submit} />
      {busy && <Busy label="Comparing with your documents..." />}
      {!!error && <ErrorState message={String(error)} />}
      {grade && (
        <View>
          <Title>Score: {grade.score} / 10</Title>
          {grade.correct.map((c, i) => (
            <Card key={`c${i}`} highlight={GOOD}>
              <View style={uiStyles.rowCentered}>
                <Icon name="check-circle" size={15} color={GOOD} />
                <Text style={[{ color: colors.text }, uiStyles.flexOne]}>{c}</Text>
              </View>
            </Card>
          ))}
          {grade.wrong.map((w, i) => (
            <Card key={`w${i}`} highlight={BAD}>
              <View style={uiStyles.rowCentered}>
                <Icon name="x-circle" size={15} color={BAD} />
                <Text style={[{ color: colors.text }, uiStyles.flexOne]}>{w.claim}</Text>
              </View>
              <Text style={{ color: colors.textSecondary }}>Actually: {w.fix}</Text><SourceLinks nums={w.src} result={result} onOpenSource={onOpenSource} />
            </Card>
          ))}
          {grade.missed.map((m, i) => (
            <Card key={`m${i}`} highlight={HUE.yellow600}><Text style={{ color: colors.text }}>Missed: {m.point}</Text><SourceLinks nums={m.src} result={result} onOpenSource={onOpenSource} /></Card>
          ))}
          {!!grade.followUp && <Text style={[{ color: colors.text }, uiStyles.followUpNote]}>Think about: {grade.followUp}</Text>}
          <GameButton label="Try again" kind="plain" onPress={() => setGrade(null)} />
        </View>
      )}
    </View>
  );
}

// ----------------------------------------------------------------- Socratic tutor
export function TutorGame({ result }: GameProps) {
  const colors = useGameColors();
  const goal: string = result.game?.data?.goal ?? result.topic;
  const [history, setHistory] = useState<{ role: 'user' | 'assistant'; content: string }[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const scroll = useRef<ScrollView>(null);
  const turn = async (next: typeof history) => {
    setBusy(true); setError('');
    try {
      const reply = await tutorTurn(result.sources, goal, next);
      setHistory([...next, { role: 'assistant', content: reply }]);
    } catch (e: any) { setError(String(e?.message || e)); }
    finally { setBusy(false); setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 100); }
  };
  useEffect(() => { void turn([]); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const send = () => {
    if (!text.trim() || busy) return;
    const next = [...history, { role: 'user' as const, content: text.trim() }];
    setHistory(next); setText('');
    void turn(next);
  };
  return (
    <View>
      <Banner>Goal: {goal}. The tutor asks questions instead of giving answers, using only your documents.</Banner>
      <ScrollView keyboardShouldPersistTaps="handled" ref={scroll} style={uiStyles.chatScroll} nestedScrollEnabled>
        {history.map((m, i) => (
          <View key={i} style={[{ alignSelf: m.role === 'user' ? ALIGNSELF_FLEX_END : ALIGNSELF_FLEX_START }, uiStyles.chatBubble, { backgroundColor: m.role === 'user' ? colors.primary : colors.surface }, uiStyles.chatBubblePad]}>
            <Text style={{ color: m.role === 'user' ? COLOR_FFF : colors.text }}>{m.content}</Text>
          </View>
        ))}
        {busy && <Busy label="Tutor is thinking..." />}
      </ScrollView>
      {!!error && <ErrorState message={String(error)} />}
      <View style={uiStyles.rowCentered}>
        <TextInput value={text} onChangeText={setText} placeholder="Your answer" placeholderTextColor={colors.textMuted} onSubmitEditing={send} accessibilityLabel="Your answer"
          style={[uiStyles.flexOne, { color: colors.text, backgroundColor: colors.surface }, uiStyles.chatInput]} />
        <GameButton label="Send" onPress={send} disabled={busy || !text.trim()} />
      </View>
    </View>
  );
}

// ----------------------------------------------------------------- explain at my level
export function LevelsGame({ result, projectId }: GameProps) {
  const colors = useGameColors();
  const update = useStudyStore((s) => s.update);
  const topic: string = result.game?.data?.topic ?? result.topic;
  const [texts, setTexts] = useState<Record<number, string>>(result.game?.data?.texts ?? {});
  const [level, setLevel] = useState(2);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (texts[level] || busy) return;
    setBusy(true); setError('');
    explainAtLevel(result.sources, topic, level)
      .then((t) => {
        const next = { ...texts, [level]: t };
        setTexts(next);
        // Cache each level in the saved item so moving back is instant later too.
        update(projectId, result.createdAt, { game: { type: 'levels', data: { ...result.game?.data, texts: next } } });
      })
      .catch((e) => setError(String(e?.message || e)))
      .finally(() => setBusy(false));
  }, [level]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View>
      <Title>{topic}</Title>
      <View style={uiStyles.levelRow}>
        {LEVELS.map((l, i) => (
          <TouchableOpacity key={l} onPress={() => setLevel(i)} accessibilityRole="button" accessibilityLabel={l} accessibilityState={{ selected: level === i }}
            style={[uiStyles.levelButton, { backgroundColor: level === i ? colors.primary : colors.surface }, uiStyles.centered]}>
            <Text style={[{ color: level === i ? COLOR_FFF : colors.text }, uiStyles.levelText]}>{l}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {busy && <Busy label={`Rewriting for ${LEVELS[level]}…`} />}
      {!!error && <ErrorState message={String(error)} />}
      {!!texts[level] && <Card><MarkdownText>{texts[level]}</MarkdownText></Card>}
    </View>
  );
}

// ----------------------------------------------------------------- mnemonic maker
export function MnemonicGame({ result, projectId }: GameProps) {
  const colors = useGameColors();
  const update = useStudyStore((s) => s.update);
  const [list, setList] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [results, setResults] = useState<{ items: string[]; acronym: string; sentence: string; rhyme: string; story: string }[]>(result.game?.data?.results ?? []);
  const make = async () => {
    const items = list.split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean).slice(0, 12);
    if (items.length < 2) { setError('Enter at least 2 items, one per line or separated by commas.'); return; }
    setBusy(true); setError('');
    try {
      const m = await makeMnemonics(items);
      // Only show an acronym that really matches the first letters.
      const fixed = { ...m, acronym: acronymMatches(m.acronym, items) ? m.acronym : items.map((x) => x[0].toUpperCase()).join('') };
      const next = [{ items, ...fixed }, ...results].slice(0, 20);
      setResults(next); setList('');
      update(projectId, result.createdAt, { game: { type: 'mnemonic', data: { results: next } } });
    } catch (e: any) { setError(String(e?.message || e)); }
    finally { setBusy(false); }
  };
  return (
    <View>
      <Banner>Type a list you need to remember (steps, names, parts), in order. You get an acronym, a sentence, a rhyme and a story.</Banner>
      <TextInput value={list} onChangeText={setList} multiline placeholder={'e.g.\nAirway\nBreathing\nCirculation'} placeholderTextColor={colors.textMuted} accessibilityLabel="Items to remember, one per line or separated by commas"
        style={[{ color: colors.text, backgroundColor: colors.surface }, uiStyles.listInput]} />
      <GameButton label={busy ? 'Making…' : 'Make mnemonics'} onPress={make} disabled={busy} />
      {!!error && <ErrorState message={String(error)} />}
      {results.map((r, i) => (
        <Card key={i}>
          <Text style={[{ color: colors.textMuted }, uiStyles.mnemonicItems]}>{r.items.join(' · ')}</Text>
          <Text style={[{ color: colors.primary }, uiStyles.acronymText]}>{r.acronym}</Text>
          {!!r.sentence && <Text style={[{ color: colors.text }, uiStyles.mnemonicLine]}>“{r.sentence}”</Text>}
          {!!r.rhyme && <Text style={[{ color: colors.text }, uiStyles.rhymeNote]}>{r.rhyme}</Text>}
          {!!r.story && <Text style={[{ color: colors.textSecondary }, uiStyles.mnemonicLine]}>{r.story}</Text>}
        </Card>
      ))}
    </View>
  );
}

// ----------------------------------------------------------------- memory palace
export function PalaceGame({ result, projectId, onOpenSource }: GameProps) {
  const colors = useGameColors();
  const stations: PalaceStation[] = result.game?.data?.stations ?? [];
  const terms: LearningTerm[] = result.game?.data?.terms ?? [];
  const [mode, setMode] = useState<'walk' | 'test'>('walk');
  const [i, setI] = useState(0);
  const [typed, setTyped] = useState('');
  const [checked, setChecked] = useState<boolean | null>(null);
  const [score, setScore] = useState(0);
  const record = useRecord(projectId);
  const st = stations[i];
  if (!st) {
    if (mode === 'walk') return (
      <View>
        <Banner>You walked the whole palace. Now test yourself: in each room, name what you placed there.</Banner>
        <GameButton label="Start the test" onPress={() => { setMode('test'); setI(0); setScore(0); }} />
      </View>
    );
    return <Finished score={score} max={stations.length} note="come back tomorrow and in 3 days to lock it in" onAgain={() => { setMode('walk'); setI(0); }} />;
  }
  const clue = terms.find((t) => t.answer === st.term)?.clue ?? '';
  return (
    <View>
      <Text style={{ color: colors.textSecondary }}>{mode === 'walk' ? 'Walk' : 'Test'} · room {i + 1} of {stations.length}</Text>
      <Card highlight={colors.primary}>
        <Text style={{ color: colors.textMuted }}>{st.room}</Text>
        {mode === 'walk' ? (
          <View>
            <Text style={[{ color: colors.text }, uiStyles.palaceTerm]}>{st.term}</Text>
            <Text style={[{ color: colors.text }, uiStyles.palaceImage]}>{st.image}</Text>
            {!!clue && <Text style={[{ color: colors.textSecondary }, uiStyles.followUpNote]}>{clue}</Text>}
            <SourceLinks nums={st.src} result={result} onOpenSource={onOpenSource} />
          </View>
        ) : (
          <View>
            <Text style={[{ color: colors.text }, uiStyles.palaceQuestion]}>What did you leave in the {st.room.toLowerCase()}?</Text>
            <TextInput value={typed} onChangeText={setTyped} editable={checked === null} autoCapitalize="characters" placeholder="Term" placeholderTextColor={colors.textMuted} accessibilityLabel={`What you left in the ${st.room}`} style={[{ color: colors.text, backgroundColor: colors.background }, uiStyles.termInput]} />
            {checked !== null && <Text style={[{ color: checked ? GOOD : BAD }, uiStyles.checkedResult]}>{checked ? 'Yes!' : `It was ${st.term}: ${st.image}`}</Text>}
          </View>
        )}
      </Card>
      {mode === 'walk' ? <GameButton label="Next room" onPress={() => setI((x) => x + 1)} />
        : checked === null ? <GameButton label="Check" disabled={!typed.trim()} onPress={() => {
          const ok = similarity(typed, st.term) >= 0.8;
          setChecked(ok); if (ok) setScore((s) => s + 1);
          record({ prompt: `Memory palace, ${st.room}: ${clue || st.image}`, answer: st.term, src: st.src }, ok);
        }} />
          : <GameButton label="Next room" onPress={() => { setChecked(null); setTyped(''); setI((x) => x + 1); }} />}
    </View>
  );
}

// ----------------------------------------------------------------- concept map
export function ConceptMapGame({ result, projectId, onOpenSource }: GameProps) {
  const colors = useGameColors();
  const { width } = useWindowDimensions();
  const map: ConceptMap = useMemo(() => result.game?.data ?? { nodes: [], edges: [] }, [result.game?.data]);
  const laid = useMemo(() => layoutConceptMap(map.nodes, map.edges), [map]);
  const [selected, setSelected] = useState<string | null>(null);
  const [quiz, setQuiz] = useState(false);
  const [qi, setQi] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const record = useRecord(projectId);
  const W = Math.min(width - 32, 760);
  const H = Math.round(W * 0.9);
  const pos = (id: string) => laid.find((n) => n.id === id)!;
  const label = (id: string) => laid.find((n) => n.id === id)?.label ?? id;
  // "Fill the link" quiz: which idea does this arrow connect to?
  const edge = map.edges[qi];
  const options = useMemo(() => {
    if (!edge) return [];
    const wrong = laid.filter((n) => n.id !== edge.to && n.id !== edge.from).map((n) => n.id).slice(0, 3);
    return [edge.to, ...wrong].sort(() => 0.5 - Math.random());
  }, [edge, laid]);
  return (
    <View>
      <View style={uiStyles.modeRow}>
        <GameButton label="Explore" kind={quiz ? 'plain' : 'primary'} onPress={() => setQuiz(false)} />
        <GameButton label="Quiz the links" kind={quiz ? 'primary' : 'plain'} onPress={() => { setQuiz(true); setQi(0); setScore(0); setPicked(null); }} />
      </View>
      {!quiz ? (
        <View>
          <Banner>Tap an idea to see how it connects.</Banner>
          <Svg width={W} height={H} style={[uiStyles.mapSvg, { backgroundColor: colors.surface }, uiStyles.mapSvgRound]}>
            {map.edges.map((e, i) => {
              const a = pos(e.from), b = pos(e.to);
              const active = selected && (e.from === selected || e.to === selected);
              return (
                <G key={i}>
                  <Line x1={a.x * W} y1={a.y * H} x2={b.x * W} y2={b.y * H} stroke={active ? colors.primary : colors.textMuted} strokeWidth={active ? 2.5 : 1} />
                  <SvgText x={((a.x + b.x) / 2) * W} y={((a.y + b.y) / 2) * H} fill={colors.textSecondary} fontSize={10} textAnchor="middle">{e.label}</SvgText>
                </G>
              );
            })}
            {laid.map((n) => {
              const w = Math.min(130, 16 + n.label.length * 7);
              return (
                <G key={n.id} onPress={() => setSelected(n.id === selected ? null : n.id)}>
                  <Rect x={n.x * W - w / 2} y={n.y * H - 14} width={w} height={28} rx={14} fill={n.id === selected ? colors.primary : colors.background} stroke={colors.primary} />
                  <SvgText x={n.x * W} y={n.y * H + 4} fill={n.id === selected ? HUE.white : colors.text} fontSize={12} fontWeight="700" textAnchor="middle">{n.label}</SvgText>
                </G>
              );
            })}
          </Svg>
          {selected && map.edges.filter((e) => e.from === selected || e.to === selected).map((e, i) => (
            <Card key={i}><Text style={{ color: colors.text }}>{label(e.from)} <Text style={{ color: colors.primary }}>{e.label}</Text> {label(e.to)}</Text><SourceLinks nums={e.src} result={result} onOpenSource={onOpenSource} /></Card>
          ))}
        </View>
      ) : !edge ? <Finished score={score} max={map.edges.length} onAgain={() => { setQi(0); setScore(0); }} /> : (
        <View>
          <Card><Text style={[{ color: colors.text }, uiStyles.quizPrompt]}>{label(edge.from)} <Text style={[{ color: colors.primary }, uiStyles.quizLink]}>{edge.label}</Text> ...?</Text></Card>
          {options.map((id) => (
            <Choice key={id} label={label(id)} disabled={picked !== null} onPress={() => {
              setPicked(id);
              const ok = id === edge.to;
              if (ok) setScore((s) => s + 1);
              record({ prompt: `${label(edge.from)} ${edge.label} ...?`, answer: label(edge.to), src: edge.src }, ok);
            }} state={picked === null ? null : id === edge.to ? 'right' : id === picked ? 'wrong' : null} />
          ))}
          {picked !== null && <GameButton label="Next link" onPress={() => { setPicked(null); setQi((x) => x + 1); }} />}
        </View>
      )}
    </View>
  );
}

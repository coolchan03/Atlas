/**
 * Travel phrases (S2-06): modern offline phrase cards grouped by situation, a phrase of the day, a language switch
 * and an optional AI translation box that runs only after the person taps it. Works as a standalone screen or
 * embedded inside Learn > Languages & Travel (`embedded`).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTheme } from '../theme';
import { useEmergencyColors, useOffGrid } from '../atlasTools/offGrid';
import { PHRASE_LANGUAGES } from '../phrases/data';
import {
  categoryMeta, entriesInCategory, phraseOfDay, type PhraseCategoryId, type PhraseEntry,
} from '../phrases/catalog';
import { clearCachedPhrases, listCachedPhrases, translatePhrase } from '../phrases/aiPhrases';
import {
  AiPanel, CategoryChips, LanguageChips, PhraseBigView, PhraseOfDayCard, PhraseRow, SavedAiList,
  touch, type SavedPhrase, type ShownPhrase,
} from '../phrases/PhrasesScreenParts';
import { speakIn, stop, onMissingLanguage } from '../atlasVoice/tts';
import { SPACING, TYPOGRAPHY } from '../constants';
import { HUE, NIGHT, ON_COLOR } from '../design/hues';
import { ConnectButton } from '../connect/ConnectButton';

const LAST_LANG = 'atlas-phrases-lang';

/** Travel phrase cards: show big to the other person, or play aloud in their language. Offline first. */
export const PhrasesScreen: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const navigation = useNavigation<any>();
  const { colors: baseColors } = useTheme();
  const colors = useEmergencyColors(baseColors);
  const night = useOffGrid((s) => s.nightRed);
  const { width } = useWindowDimensions();
  const [code, setCode] = useState(PHRASE_LANGUAGES[0].code);
  const [category, setCategory] = useState<PhraseCategoryId | 'all'>('all');
  const [shown, setShown] = useState<ShownPhrase | null>(null);
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedPhrase[]>([]);
  const [cacheTick, setCacheTick] = useState(0);
  const lang = PHRASE_LANGUAGES.find((l) => l.code === code) ?? PHRASE_LANGUAGES[0];
  const langRef = useRef(lang);
  langRef.current = lang;
  const accent = night ? NIGHT.bar : colors.primary;

  useEffect(() => {
    AsyncStorage.getItem(LAST_LANG).then((v) => { if (v && PHRASE_LANGUAGES.some((l) => l.code === v)) setCode(v); }).catch(() => undefined);
    onMissingLanguage(() => Alert.alert('Voice not installed', `Your phone has no ${langRef.current.name} voice yet. Settings > Text-to-speech > install voice data for ${langRef.current.name} (download it while you have internet).`));
    return () => { onMissingLanguage(null); stop(); };
  }, []);

  useEffect(() => {
    let live = true;
    listCachedPhrases(code).then((list) => { if (live) setSaved(list); }).catch(() => { if (live) setSaved([]); });
    return () => { live = false; };
  }, [code, cacheTick]);

  const pickLang = (next: string): void => {
    setCode(next);
    setShown(null);
    setAiError(null);
    AsyncStorage.setItem(LAST_LANG, next).catch(() => undefined);
  };
  const daily = useMemo(() => phraseOfDay(lang, new Date()), [lang]);
  const dailyMeta = categoryMeta(daily.category);
  const entries = useMemo(() => entriesInCategory(lang, category), [lang, category]);
  const categoryInfo = category === 'all' ? null : categoryMeta(category);
  const showEntry = (entry: PhraseEntry, label?: string): void => {
    setShown({ text: entry.text, ...(entry.roman ? { roman: entry.roman } : {}), en: entry.english, label: label ?? categoryMeta(entry.category).label });
  };

  const generate = async (): Promise<void> => {
    const english = custom.trim();
    if (!english || busy) return;
    setBusy(true);
    setAiError(null);
    try {
      const result = await translatePhrase(english, lang);
      if (!result.ok) { setAiError(result.message); return; }
      setShown({
        text: result.phrase.text, ...(result.phrase.roman ? { roman: result.phrase.roman } : {}),
        en: `${result.phrase.en} (translated by the AI - may contain mistakes)`,
        label: result.cached ? 'Saved AI translation' : 'AI translation', ai: true, cached: result.cached,
      });
      setCustom('');
      setCacheTick((n) => n + 1);
    } catch {
      setAiError('Could not translate that phrase. Check your connection, then try again.');
    } finally {
      setBusy(false);
    }
  };

  if (shown) {
    return (
      <PhraseBigView shown={shown} langName={lang.name} embedded={embedded} width={width} colors={colors} accent={accent}
        onPlay={() => speakIn(shown.text, code)} onBack={() => { stop(); setShown(null); }} />
    );
  }

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={embedded ? [] : ['top']} testID="phrases-screen">
      {!embedded && (
        <View style={[styles.header, { backgroundColor: night ? NIGHT.bar : HUE.blue600 }]}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => navigation.goBack()} style={[styles.iconBtn, touch]} testID="phrases-back">
            <Icon name="arrow-left" size={22} color={ON_COLOR} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: ON_COLOR }]}>Travel phrases</Text>
          <ConnectButton />
        </View>
      )}
      <LanguageChips code={code} onPick={pickLang} colors={colors} accent={accent} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {embedded && <Text style={[styles.pageTitle, { color: colors.text }]}>Travel phrases</Text>}
        <Text style={[styles.intro, { color: colors.textSecondary }]}>
          Tap a phrase to show it big to the other person, or tap the speaker to play it in {lang.name}. Works offline. Translations were written by an AI, so check important ones with a local when you can.
        </Text>

        <Text style={[styles.sectionTitle, { color: colors.text }]}>Phrase of the day</Text>
        <PhraseOfDayCard daily={daily} meta={dailyMeta} colors={colors} accent={accent} langName={lang.name}
          onShow={() => showEntry(daily, `Phrase of the day · ${dailyMeta.label}`)} onPlay={() => speakIn(daily.text, code)} />

        <Text style={[styles.sectionTitle, { color: colors.text }]}>Phrases by situation</Text>
        <CategoryChips category={category} onPick={setCategory} colors={colors} accent={accent} />
        <Text style={[styles.help, { color: colors.textMuted }]} testID="phrase-category-note">
          {categoryInfo ? categoryInfo.description : 'All offline phrases for this language, in one list.'}
        </Text>
        {entries.map((entry) => (
          <PhraseRow key={entry.index} entry={entry} colors={colors} accent={accent}
            onShow={() => showEntry(entry)} onPlay={() => speakIn(entry.text, code)} />
        ))}

        <Text style={[styles.sectionTitle, { color: colors.text }]}>Say something else</Text>
        <AiPanel open={aiOpen} value={custom} busy={busy} error={aiError} colors={colors} accent={accent}
          onOpen={() => setAiOpen(true)} onClose={() => { setAiOpen(false); setAiError(null); }}
          onChange={(t) => { setCustom(t); if (aiError) setAiError(null); }} onGenerate={() => { void generate(); }} />

        <SavedAiList saved={saved} langName={lang.name} colors={colors} accent={accent}
          onShow={(item) => setShown({ text: item.text, ...(item.roman ? { roman: item.roman } : {}), en: item.english, label: 'Saved AI translation', ai: true, cached: true })}
          onPlay={(item) => speakIn(item.text, code)}
          onClear={() => { const current = lang.code; setSaved([]); void clearCachedPhrases(current).then(() => setCacheTick((n) => n + 1)).catch(() => setCacheTick((n) => n + 1)); }} />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs },
  headerTitle: { ...TYPOGRAPHY.h2, marginLeft: SPACING.xs },
  iconBtn: { alignItems: 'center', justifyContent: 'center' },
  content: { padding: SPACING.md, paddingBottom: 96, width: '100%', maxWidth: 920, alignSelf: 'center', gap: SPACING.sm },
  pageTitle: { ...TYPOGRAPHY.h2 },
  intro: { ...TYPOGRAPHY.bodySmall },
  sectionTitle: { ...TYPOGRAPHY.h2, marginTop: SPACING.sm },
  help: { ...TYPOGRAPHY.bodySmall },
});

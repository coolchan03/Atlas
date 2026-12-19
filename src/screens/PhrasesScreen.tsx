import React, { useEffect, useState } from 'react';
import { StyleSheet, ActivityIndicator, Alert, ScrollView, Text, TextInput, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTheme } from '../theme';
import { useEmergencyColors, useOffGrid } from '../atlasTools/offGrid';
import { PHRASES_EN, PHRASE_LANGUAGES, Phrase } from '../phrases/data';
import { speakIn, stop, onMissingLanguage } from '../atlasVoice/tts';
import { ensureTextModel } from '../atlasTools/models';
import { completeSmallTask } from '../services/engines';
import { whatToTry } from '../utils/whatToTry';
import { HUE, NIGHT, ON_COLOR } from '../design/hues';
import { FONT_SIZE, SPACING } from '../constants';

const BACKGROUNDCOLOR_111 = HUE.gray900;
const COLOR_FFF = ON_COLOR;
const COLOR_CCC = HUE.gray300;
const COLOR_888 = HUE.gray400;
const BACKGROUNDCOLOR_2563EB = HUE.blue600;
const BACKGROUNDCOLOR_333 = HUE.gray800;
const uiStyles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BACKGROUNDCOLOR_111 },
  intro: { flex: 1, justifyContent: 'center', padding: SPACING.xl },
  whiteText: { color: COLOR_FFF },
  introTitle: { fontWeight: '400', textAlign: 'center' },
  introBody: { color: COLOR_CCC },
  introHint: { textAlign: 'center', marginTop: SPACING.lg },
  introMeta: { color: COLOR_888, fontSize: FONT_SIZE.subtitle, textAlign: 'center', marginTop: 28 },
  introActions: { flexDirection: 'row', justifyContent: 'center', paddingBottom: 30, gap: SPACING.lg },
  primaryButton: { backgroundColor: BACKGROUNDCOLOR_2563EB, borderRadius: 30, paddingHorizontal: 26, paddingVertical: 14, flexDirection: 'row', alignItems: 'center' },
  primaryButtonText: { color: COLOR_FFF, fontSize: FONT_SIZE.title, marginLeft: SPACING.sm },
  secondaryButton: { backgroundColor: BACKGROUNDCOLOR_333, borderRadius: 30, paddingHorizontal: 26, paddingVertical: 14 },
  secondaryButtonText: { color: COLOR_FFF, fontSize: FONT_SIZE.title },
  flexOne: { flex: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'center', padding: SPACING.md },
  headerButton: { padding: 6 },
  headerTitle: { color: COLOR_FFF, fontSize: FONT_SIZE.display, fontWeight: '400', marginLeft: SPACING.sm },
  flexGrowZero: { flexGrow: 0 },
  padComfort: { padding: 10 },
  chip: { paddingHorizontal: 14, paddingVertical: SPACING.sm, borderRadius: 18, marginRight: SPACING.sm },
  content: { padding: SPACING.md, paddingBottom: 120, width: '100%', maxWidth: 920, alignSelf: 'center' },
  introText: { fontSize: FONT_SIZE.small, marginBottom: 10 },
  card: { borderRadius: 10, padding: SPACING.md, marginBottom: SPACING.md },
  cardTitle: { fontWeight: '400', marginBottom: 6 },
  row: { flexDirection: 'row' },
  rowButton: { borderRadius: 8, padding: 10 },
  applyButton: { marginLeft: SPACING.sm, backgroundColor: BACKGROUNDCOLOR_2563EB, borderRadius: 8, paddingHorizontal: 14, justifyContent: 'center' },
  rowCenter: { flexDirection: 'row', alignItems: 'center' },
  field: { borderRadius: 10, marginBottom: SPACING.sm },
  listRow: { flex: 1, padding: 14 },
  small: { fontSize: FONT_SIZE.small },
  itemTitle: { fontSize: FONT_SIZE.heading, fontWeight: '400', marginTop: 2 },
  itemBody: { fontSize: FONT_SIZE.body, marginTop: 2 },
  padLarge: { padding: SPACING.lg },
});


const LAST_LANG = 'atlas-phrases-lang';

/** Travel phrase cards: show big to the other person, or play aloud in their language. Offline. */
export const PhrasesScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const { colors: baseColors } = useTheme();
  const colors = useEmergencyColors(baseColors);
  const night = useOffGrid((st) => st.nightRed);
  const bar = (c: string) => (night ? NIGHT.bar : c);
  const { width } = useWindowDimensions();
  const [code, setCode] = useState(PHRASE_LANGUAGES[0].code);
  const [shown, setShown] = useState<{ text: string; roman?: string; en: string } | null>(null);
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState(false);
  const lang = PHRASE_LANGUAGES.find((l) => l.code === code)!;
  const langRef = React.useRef(lang);
  langRef.current = lang;

  useEffect(() => {
    AsyncStorage.getItem(LAST_LANG).then((v) => { if (v && PHRASE_LANGUAGES.some((l) => l.code === v)) setCode(v); }).catch(() => undefined);
    onMissingLanguage(() => Alert.alert('Voice not installed', `Your phone has no ${langRef.current.name} voice yet. Settings > Text-to-speech > install voice data for ${langRef.current.name} (download it while you have internet).`));
    return () => { onMissingLanguage(null); stop(); };
  }, []);

  const pickLang = (c: string) => { setCode(c); AsyncStorage.setItem(LAST_LANG, c).catch(() => undefined); };

  const translate = async () => {
    if (!custom.trim()) return;
    setBusy(true);
    try {
      await ensureTextModel(null);
      const out: string = await completeSmallTask([
        { id: 's', role: 'system', content: `You translate short phrases into ${lang.name}. Reply with ONLY the translation${/^(ja|zh|ar|hi|ru)/.test(code) ? ', then on a new line the pronunciation in Latin letters' : ''}. No explanations.`, timestamp: 0 },
        { id: 'u', role: 'user', content: custom.trim(), timestamp: 0 },
      ], 'The model is busy with a chat. Try again in a moment.');
      const lines = out.replace(/<think>[\s\S]*?<\/think>/g, '').trim().split('\n').map((l) => l.trim()).filter(Boolean);
      setShown({ text: lines[0] || '', roman: /^(ja|zh|ar|hi|ru)/.test(code) ? lines[1] : undefined, en: `${custom.trim()} (translated by the AI - may contain mistakes)` });
    } catch (e: any) {
      Alert.alert('Could not translate', whatToTry(e));
    } finally { setBusy(false); }
  };

  if (shown) {
    const big = Math.min(64, Math.max(30, width / 12));
    return (
      <SafeAreaView style={uiStyles.root}>
        <TouchableOpacity style={uiStyles.intro} activeOpacity={1} onPress={() => { stop(); setShown(null); }}>
          <Text style={[uiStyles.whiteText, { fontSize: big }, uiStyles.introTitle]}>{shown.text}</Text>
          {!!shown.roman && <Text style={[uiStyles.introBody, { fontSize: big * 0.45 }, uiStyles.introHint]}>{shown.roman}</Text>}
          <Text style={uiStyles.introMeta}>{shown.en}</Text>
        </TouchableOpacity>
        <View style={uiStyles.introActions}>
          <TouchableOpacity onPress={() => speakIn(shown.text, code)} style={uiStyles.primaryButton}>
            <Icon name="volume-2" size={22} color={ON_COLOR} /><Text style={uiStyles.primaryButtonText}>Play</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => { stop(); setShown(null); }} style={uiStyles.secondaryButton}>
            <Text style={uiStyles.secondaryButtonText}>Back</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[uiStyles.flexOne, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={[uiStyles.headerRow, { backgroundColor: bar(HUE.blue600) }]}>
        <TouchableOpacity accessibilityLabel="Go back" onPress={() => navigation.goBack()} style={uiStyles.headerButton}><Icon name="arrow-left" size={22} color={ON_COLOR} /></TouchableOpacity>
        <Text style={uiStyles.headerTitle}>Phrases</Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={uiStyles.flexGrowZero} contentContainerStyle={uiStyles.padComfort}>
        {PHRASE_LANGUAGES.map((l) => (
          <TouchableOpacity key={l.code} onPress={() => pickLang(l.code)} style={[uiStyles.chip, { backgroundColor: l.code === code ? BACKGROUNDCOLOR_2563EB : colors.surface }]}>
            <Text style={{ color: l.code === code ? COLOR_FFF : colors.text }}>{l.name} · {l.native}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      <ScrollView contentContainerStyle={uiStyles.content} keyboardShouldPersistTaps="handled">
        <Text style={[{ color: colors.textMuted }, uiStyles.introText]}>
          Tap a phrase to show it big to the other person; the speaker plays it in {lang.name} with your phone's voice. Translations were written by an AI - the meaning should be clear, but check important ones with a local when you can.
        </Text>
        <View style={[{ backgroundColor: colors.surface }, uiStyles.card]}>
          <Text style={[{ color: colors.text }, uiStyles.cardTitle]}>Translate anything (uses the loaded AI model, offline)</Text>
          <View style={uiStyles.row}>
            <TextInput value={custom} onChangeText={setCustom} onSubmitEditing={translate} placeholder="e.g. My friend is not breathing" placeholderTextColor={colors.textMuted}
              style={[uiStyles.flexOne, { backgroundColor: colors.background, color: colors.text }, uiStyles.rowButton]} />
            <TouchableOpacity accessibilityLabel="Next" onPress={translate} disabled={busy} style={uiStyles.applyButton}>
              {busy ? <ActivityIndicator color={ON_COLOR} /> : <Icon name="arrow-right" size={18} color={ON_COLOR} />}
            </TouchableOpacity>
          </View>
        </View>
        {lang.phrases.map((p: Phrase, i: number) => (
          <View key={i} style={[uiStyles.rowCenter, { backgroundColor: colors.surface }, uiStyles.field]}>
            <TouchableOpacity style={uiStyles.listRow} onPress={() => setShown({ text: p[0], roman: p[1], en: PHRASES_EN[i] })}>
              <Text style={[{ color: colors.textMuted }, uiStyles.small]}>{PHRASES_EN[i]}</Text>
              <Text style={[{ color: colors.text }, uiStyles.itemTitle]}>{p[0]}</Text>
              {!!p[1] && <Text style={[{ color: colors.textSecondary }, uiStyles.itemBody]}>{p[1]}</Text>}
            </TouchableOpacity>
            <TouchableOpacity onPress={() => speakIn(p[0], code)} style={uiStyles.padLarge} accessibilityLabel="Play">
              <Icon name="volume-2" size={22} color={HUE.blue600} />
            </TouchableOpacity>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
};

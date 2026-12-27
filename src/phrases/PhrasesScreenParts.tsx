/** Building blocks of the Travel phrases screen (S2-06), kept apart so each piece is small and easy to check. */
import React from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { SPACING, TYPOGRAPHY, FONT_SIZE } from '../constants';
import { bestOnPrimary } from '../theme/palettes';
import { PHRASE_LANGUAGES } from './data';
import { PHRASE_CATEGORIES, type PhraseCategoryId, type PhraseCategoryMeta, type PhraseEntry } from './catalog';
import type { AiPhrase } from './aiPhrases';

export const touch = { minHeight: 48, minWidth: 48 };

export interface ShownPhrase {
  text: string;
  roman?: string;
  en: string;
  label?: string;
  ai?: boolean;
  cached?: boolean;
}

export type SavedPhrase = AiPhrase & { english: string; at: number };

type Palette = Record<string, string>;

export const LanguageChips: React.FC<{ code: string; onPick: (code: string) => void; colors: Palette; accent: string }> = ({ code, onPick, colors, accent }) => (
  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.langBar} contentContainerStyle={styles.chipRow} testID="phrase-languages">
    {PHRASE_LANGUAGES.map((l) => {
      const on = l.code === code;
      return (
        <TouchableOpacity key={l.code} testID={`phrase-lang-${l.code}`} accessibilityRole="button" accessibilityLabel={`${l.name} phrases`}
          accessibilityState={{ selected: on }} onPress={() => onPick(l.code)}
          style={[styles.chip, touch, { backgroundColor: on ? accent : colors.surface, borderColor: on ? accent : colors.border }]}>
          <Text style={[styles.chipText, { color: on ? bestOnPrimary(accent) : colors.text }]}>{l.name} · {l.native}</Text>
        </TouchableOpacity>
      );
    })}
  </ScrollView>
);

export const PhraseOfDayCard: React.FC<{
  daily: PhraseEntry; meta: PhraseCategoryMeta; colors: Palette; accent: string;
  onShow: () => void; onPlay: () => void; langName: string;
}> = ({ daily, meta, colors, accent, onShow, onPlay, langName }) => (
  <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="phrase-of-day">
    <View style={styles.rowBetween}>
      <Text style={[styles.kicker, { color: colors.textSecondary }]}>{meta.label}</Text>
      <Icon name={meta.icon} size={18} color={accent} />
    </View>
    <TouchableOpacity onPress={onShow} accessibilityRole="button" accessibilityLabel={`Show phrase of the day: ${daily.english}`} testID="phrase-of-day-show">
      <Text style={[styles.english, { color: colors.textMuted }]}>{daily.english}</Text>
      <Text style={[styles.dailyText, { color: colors.text }]}>{daily.text}</Text>
      {!!daily.roman && <Text style={[styles.roman, { color: colors.textSecondary }]}>{daily.roman}</Text>}
    </TouchableOpacity>
    <TouchableOpacity style={[styles.playRow, touch, { borderColor: colors.border }]} onPress={onPlay}
      accessibilityRole="button" accessibilityLabel={`Play phrase of the day in ${langName}`} testID="phrase-of-day-play">
      <Icon name="volume-2" size={18} color={accent} /><Text style={[styles.playRowText, { color: colors.text }]}>Play in {langName}</Text>
    </TouchableOpacity>
  </View>
);

export const CategoryChips: React.FC<{ category: PhraseCategoryId | 'all'; onPick: (id: PhraseCategoryId | 'all') => void; colors: Palette; accent: string }> = ({ category, onPick, colors, accent }) => (
  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow} testID="phrase-categories">
    <TouchableOpacity testID="phrase-cat-all" accessibilityRole="button" accessibilityLabel="All situations" accessibilityState={{ selected: category === 'all' }}
      onPress={() => onPick('all')} style={[styles.catChip, touch, { backgroundColor: category === 'all' ? accent : colors.surface, borderColor: category === 'all' ? accent : colors.border }]}>
      <Icon name="grid" size={16} color={category === 'all' ? bestOnPrimary(accent) : colors.textSecondary} />
      <Text style={[styles.chipText, { color: category === 'all' ? bestOnPrimary(accent) : colors.text }]}>All</Text>
    </TouchableOpacity>
    {PHRASE_CATEGORIES.map((c) => {
      const on = category === c.id;
      return (
        <TouchableOpacity key={c.id} testID={`phrase-cat-${c.id}`} accessibilityRole="button" accessibilityLabel={`${c.label} phrases`} accessibilityState={{ selected: on }}
          onPress={() => onPick(c.id)} style={[styles.catChip, touch, { backgroundColor: on ? accent : colors.surface, borderColor: on ? accent : colors.border }]}>
          <Icon name={c.icon} size={16} color={on ? bestOnPrimary(accent) : colors.textSecondary} />
          <Text style={[styles.chipText, { color: on ? bestOnPrimary(accent) : colors.text }]}>{c.label}</Text>
        </TouchableOpacity>
      );
    })}
  </ScrollView>
);

export const PhraseRow: React.FC<{ entry: PhraseEntry; colors: Palette; accent: string; onShow: () => void; onPlay: () => void }> = ({ entry, colors, accent, onShow, onPlay }) => (
  <View style={[styles.rowCard, { backgroundColor: colors.surface, borderColor: colors.border }]} testID={`phrase-row-${entry.index}`}>
    <TouchableOpacity style={styles.flexOne} onPress={onShow} accessibilityRole="button" accessibilityLabel={`Show phrase: ${entry.english}`} testID={`phrase-show-${entry.index}`}>
      <Text style={[styles.english, { color: colors.textMuted }]}>{entry.english}</Text>
      <Text style={[styles.phraseText, { color: colors.text }]}>{entry.text}</Text>
      {!!entry.roman && <Text style={[styles.roman, { color: colors.textSecondary }]}>{entry.roman}</Text>}
    </TouchableOpacity>
    <TouchableOpacity style={[styles.iconBtn, touch]} onPress={onPlay} accessibilityRole="button" accessibilityLabel={`Play: ${entry.english}`} testID={`phrase-play-${entry.index}`}>
      <Icon name="volume-2" size={22} color={accent} />
    </TouchableOpacity>
  </View>
);

export const PhraseBigView: React.FC<{
  shown: ShownPhrase; langName: string; embedded: boolean; width: number; colors: Palette; accent: string;
  onPlay: () => void; onBack: () => void;
}> = ({ shown, langName, embedded, width, colors, accent, onPlay, onBack }) => {
  const big = Math.min(64, Math.max(30, width / 12));
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={embedded ? [] : ['top']} testID="phrase-big">
      <TouchableOpacity style={styles.bigBody} activeOpacity={1} onPress={onBack} accessibilityRole="button" accessibilityLabel="Back to the phrase list" testID="phrase-big-area">
        <Text style={[styles.bigMeta, { color: colors.textSecondary }]}>{shown.label ?? 'Travel phrase'}</Text>
        <Text style={[styles.bigText, { color: colors.text, fontSize: big }]} testID="phrase-big-text">{shown.text}</Text>
        {!!shown.roman && <Text style={[styles.bigRoman, { color: colors.textSecondary, fontSize: Math.round(big * 0.42) }]}>{shown.roman}</Text>}
        <Text style={[styles.bigEn, { color: colors.textMuted }]}>{shown.en}</Text>
        {shown.ai && <Text style={[styles.bigNote, { color: colors.textMuted }]}>{shown.cached ? 'Saved on this device from an earlier AI translation. May contain mistakes.' : 'Translated by the AI on this device. May contain mistakes.'}</Text>}
      </TouchableOpacity>
      <View style={styles.bigActions}>
        <TouchableOpacity style={[styles.primaryBtn, touch, { backgroundColor: accent }]} onPress={onPlay}
          accessibilityRole="button" accessibilityLabel={`Play in ${langName}`} testID="phrase-big-play">
          <Icon name="volume-2" size={22} color={bestOnPrimary(accent)} /><Text style={[styles.primaryBtnText, { color: bestOnPrimary(accent) }]}>Play</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.secondaryBtn, touch, { backgroundColor: colors.surface, borderColor: colors.border }]} onPress={onBack}
          accessibilityRole="button" accessibilityLabel="Back" testID="phrase-big-back">
          <Text style={[styles.secondaryBtnText, { color: colors.text }]}>Back</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

export const AiPanel: React.FC<{
  open: boolean; value: string; busy: boolean; error: string | null; colors: Palette; accent: string;
  onOpen: () => void; onClose: () => void; onChange: (value: string) => void; onGenerate: () => void;
}> = ({ open, value, busy, error, colors, accent, onOpen, onClose, onChange, onGenerate }) => {
  if (!open) {
    return (
      <>
        <Text style={[styles.help, { color: colors.textSecondary }]}>The offline phrases above need no model. You can also translate your own phrase with the loaded AI model when you choose.</Text>
        <TouchableOpacity style={[styles.playRow, touch, { borderColor: colors.border, backgroundColor: colors.surface }]} onPress={onOpen} accessibilityRole="button" testID="phrase-ai-open">
          <Icon name="cpu" size={18} color={accent} /><Text style={[styles.playRowText, { color: colors.text }]}>Translate your own phrase with AI (optional)</Text>
        </TouchableOpacity>
      </>
    );
  }
  const disabled = busy || !value.trim();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="phrase-ai-card">
      <Text style={[styles.help, { color: colors.textSecondary }]}>Uses the loaded AI model on this phone. It is optional and can make mistakes. Nothing is sent anywhere.</Text>
      <TextInput value={value} onChangeText={onChange} placeholder="Type a short phrase in English" placeholderTextColor={colors.textMuted}
        accessibilityLabel="Phrase in English" testID="phrase-ai-input" maxLength={160}
        style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]} />
      <View style={styles.buttonRow}>
        <TouchableOpacity style={[styles.primaryBtn, touch, { backgroundColor: accent }, disabled && styles.disabled]} onPress={onGenerate} disabled={disabled}
          accessibilityRole="button" accessibilityLabel="Generate with AI" accessibilityState={{ disabled }} testID="phrase-ai-go">
          {busy ? <ActivityIndicator size="small" color={bestOnPrimary(accent)} /> : <Icon name="zap" size={18} color={bestOnPrimary(accent)} />}
          <Text style={[styles.primaryBtnText, { color: bestOnPrimary(accent) }]}>{busy ? 'Translating…' : 'Generate with AI'}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.secondaryBtn, touch, { backgroundColor: colors.background, borderColor: colors.border }]} onPress={onClose}
          accessibilityRole="button" accessibilityLabel="Hide AI translation" testID="phrase-ai-close">
          <Text style={[styles.secondaryBtnText, { color: colors.text }]}>Hide</Text>
        </TouchableOpacity>
      </View>
      {error && <Text style={[styles.errorText, { color: colors.error }]} testID="phrase-ai-error">{error}</Text>}
    </View>
  );
};

export const SavedAiList: React.FC<{
  saved: SavedPhrase[]; langName: string; colors: Palette; accent: string;
  onShow: (item: SavedPhrase) => void; onPlay: (item: SavedPhrase) => void; onClear: () => void;
}> = ({ saved, langName, colors, accent, onShow, onPlay, onClear }) => {
  if (!saved.length) return null;
  return (
    <View style={styles.savedBox} testID="phrase-ai-saved">
      <Text style={[styles.sectionTitle, { color: colors.text }]}>Saved AI translations on this device</Text>
      <Text style={[styles.help, { color: colors.textMuted }]}>Only phrases you generated with AI are kept here for {langName}. They are not copied to a backup.</Text>
      {saved.map((item, i) => (
        <View key={`${item.at}-${i}`} style={[styles.rowCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <TouchableOpacity style={styles.flexOne} onPress={() => onShow(item)} accessibilityRole="button" accessibilityLabel={`Show saved AI translation: ${item.english}`} testID={`phrase-ai-saved-show-${i}`}>
            <Text style={[styles.english, { color: colors.textMuted }]}>{item.english}</Text>
            <Text style={[styles.phraseText, { color: colors.text }]}>{item.text}</Text>
            {!!item.roman && <Text style={[styles.roman, { color: colors.textSecondary }]}>{item.roman}</Text>}
          </TouchableOpacity>
          <TouchableOpacity style={[styles.iconBtn, touch]} onPress={() => onPlay(item)} accessibilityRole="button" accessibilityLabel={`Play saved AI translation: ${item.english}`} testID={`phrase-ai-saved-play-${i}`}>
            <Icon name="volume-2" size={22} color={accent} />
          </TouchableOpacity>
        </View>
      ))}
      <TouchableOpacity style={[styles.playRow, touch, { borderColor: colors.border }]} onPress={onClear} accessibilityRole="button" testID="phrase-ai-clear">
        <Icon name="trash-2" size={16} color={accent} /><Text style={[styles.playRowText, { color: colors.text }]}>Clear saved AI translations for {langName}</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flexOne: { flex: 1 },
  langBar: { flexGrow: 0 },
  chipRow: { gap: SPACING.sm, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm },
  chip: { justifyContent: 'center', paddingHorizontal: SPACING.md, borderRadius: 24, borderWidth: 1 },
  catChip: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, paddingHorizontal: SPACING.md, borderRadius: 24, borderWidth: 1 },
  chipText: { ...TYPOGRAPHY.bodySmall },
  card: { borderWidth: 1, borderRadius: 14, padding: SPACING.md, gap: SPACING.sm },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  kicker: { ...TYPOGRAPHY.label, textTransform: 'uppercase' },
  english: { ...TYPOGRAPHY.meta, fontSize: FONT_SIZE.small },
  dailyText: { ...TYPOGRAPHY.h1, marginTop: 2 },
  phraseText: { ...TYPOGRAPHY.body, fontSize: FONT_SIZE.subtitle, marginTop: 2 },
  roman: { ...TYPOGRAPHY.bodySmall, marginTop: 2 },
  rowCard: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12, paddingLeft: SPACING.md, marginTop: SPACING.xs },
  buttonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, alignItems: 'center' },
  iconBtn: { alignItems: 'center', justifyContent: 'center' },
  playRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACING.xs, borderWidth: 1, borderRadius: 12, paddingHorizontal: SPACING.md },
  playRowText: { ...TYPOGRAPHY.bodySmall },
  help: { ...TYPOGRAPHY.bodySmall },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: SPACING.md, minHeight: 48, ...TYPOGRAPHY.body },
  primaryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACING.xs, borderRadius: 24, paddingHorizontal: SPACING.lg },
  disabled: { opacity: 0.5 },
  primaryBtnText: { ...TYPOGRAPHY.body },
  secondaryBtn: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 24, paddingHorizontal: SPACING.lg },
  secondaryBtnText: { ...TYPOGRAPHY.body },
  errorText: { ...TYPOGRAPHY.bodySmall },
  savedBox: { gap: SPACING.xs, marginTop: SPACING.sm },
  sectionTitle: { ...TYPOGRAPHY.h2, marginTop: SPACING.sm },
  bigBody: { flex: 1, justifyContent: 'center', padding: SPACING.xl },
  bigMeta: { ...TYPOGRAPHY.label, textAlign: 'center', textTransform: 'uppercase' },
  bigText: { ...TYPOGRAPHY.h1, textAlign: 'center', marginTop: SPACING.md },
  bigRoman: { textAlign: 'center', marginTop: SPACING.md },
  bigEn: { ...TYPOGRAPHY.body, textAlign: 'center', marginTop: SPACING.xl },
  bigNote: { ...TYPOGRAPHY.meta, textAlign: 'center', marginTop: SPACING.sm },
  bigActions: { flexDirection: 'row', justifyContent: 'center', gap: SPACING.md, paddingBottom: SPACING.xl, paddingHorizontal: SPACING.lg },
});

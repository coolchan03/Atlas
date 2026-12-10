import React, { useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import { PHRASE_LANGUAGES } from '../phrases/data';
import { Choice } from '../components/games/kit';
import { useLanguage } from './store';
import { speakVaried } from './voices';
import { VACATION_LANGUAGES, buildVacationQuiz, vacationItems, type VacationQuestion } from './vacationBasics';
import { createStyles } from './VacationBasicsScreen.styles';

const nameOf = (code: string) => PHRASE_LANGUAGES.find((l) => l.code === code)?.name ?? code;

/**
 * Vacation basics: everyday travel phrases for one destination language, each with a
 * pronunciation hint and a play button, plus a short multiple-choice practice quiz.
 * Phrases and quiz logic live in vacationBasics.ts; this screen only shows them.
 */
export const VacationBasicsScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const learning = useLanguage((s) => s.language);
  const [code, setCode] = useState(VACATION_LANGUAGES.includes(learning) ? learning : VACATION_LANGUAGES[0]);
  const [quiz, setQuiz] = useState<VacationQuestion[] | null>(null);
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const items = vacationItems(code) ?? [];

  const pickLang = (c: string) => { setCode(c); setQuiz(null); };
  const startQuiz = () => { setQuiz(buildVacationQuiz(items)); setIdx(0); setPicked(null); setScore(0); };
  const choose = (option: string) => {
    if (picked || !quiz) return;
    setPicked(option);
    if (option === quiz[idx].answer) setScore((s) => s + 1);
  };
  const next = () => { setPicked(null); setIdx((i) => i + 1); };

  const header = (
    <View style={styles.header}>
      <TouchableOpacity accessibilityLabel="Back" onPress={() => (quiz ? setQuiz(null) : navigation.goBack())} style={styles.backButton}>
        <Icon name="arrow-left" size={22} color={colors.text} />
      </TouchableOpacity>
      <Text style={styles.title}>Vacation basics</Text>
    </View>
  );

  const langRow = (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.langRow}>
      {VACATION_LANGUAGES.map((c) => (
        <TouchableOpacity key={c} onPress={() => pickLang(c)} accessibilityLabel={nameOf(c)}
          style={[styles.chip, c === code && styles.chipOn]}>
          <Text style={c === code ? styles.chipTextOn : styles.chipText}>{nameOf(c)}</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );

  if (quiz) {
    const done = idx >= quiz.length;
    const q = quiz[Math.min(idx, quiz.length - 1)];
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        {header}
        {langRow}
        <ScrollView contentContainerStyle={styles.scroll}>
          {done ? (
            <>
              <Text style={styles.result} testID="vacation-score">Score {score} of {quiz.length}</Text>
              <TouchableOpacity onPress={startQuiz} style={styles.primaryButton}><Text style={styles.primaryButtonText}>Practice again</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => setQuiz(null)} style={styles.primaryButton}><Text style={styles.primaryButtonText}>Back to phrases</Text></TouchableOpacity>
            </>
          ) : (
            <>
              <Text style={styles.progress}>{idx + 1} of {quiz.length}</Text>
              <Text style={styles.prompt} testID="vacation-prompt">How do you say "{q.prompt}" in {nameOf(code)}?</Text>
              {q.options.map((o) => (
                <Choice key={o} label={o} disabled={!!picked} onPress={() => choose(o)}
                  state={picked ? (o === q.answer ? 'right' : o === picked ? 'wrong' : null) : null} />
              ))}
              {!!picked && (
                <TouchableOpacity onPress={next} style={styles.primaryButton} accessibilityLabel="Next question">
                  <Text style={styles.primaryButtonText}>Next</Text>
                </TouchableOpacity>
              )}
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {header}
      {langRow}
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.intro}>
          Phrases for a trip. Tap the speaker to hear one. The meanings and pronunciations were written by an AI, so check important ones with a local.
        </Text>
        {items.map((p) => (
          <View key={p.en} style={styles.row} testID={`vacation-phrase-${p.en}`}>
            <View style={styles.rowMain}>
              <Text style={styles.en}>{p.en}</Text>
              <Text style={styles.text}>{p.text}</Text>
              <Text style={styles.hint}>{p.hint}</Text>
            </View>
            <TouchableOpacity onPress={() => speakVaried(p.text, code, 'vacation')} accessibilityLabel={`Play ${p.text}`} style={styles.speaker}>
              <Icon name="volume-2" size={22} color={colors.primary} />
            </TouchableOpacity>
          </View>
        ))}
        <TouchableOpacity onPress={startQuiz} style={styles.primaryButton} testID="vacation-practice">
          <Text style={styles.primaryButtonText}>Practice quiz</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
};

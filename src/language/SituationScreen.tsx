import React, { useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useThemedStyles } from '../theme';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { languageExtras } from './extras';
import { AI_NOTE, ExtraHeader, SayButton, StartBox } from './extraKit';
import { createStyles } from './ListeningScreen.styles';
import { languageService } from './languageService';
import { useLanguage } from './store';
import { Tappable } from './Tappable';
import type { SituationLesson } from './situation';

const NONE: SituationLesson[] = []; // one shared empty list: a new [] on every read makes the store re-render forever
const IDEAS = ['I lost my passport', 'Ordering at a restaurant', 'Asking for directions', 'At the doctor', 'Checking in to a hotel'];

/** Tiny lesson for a moment: describe a situation, get the phrases, key words, a short exchange and a note for exactly that. */
export const SituationScreen: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const past = useLanguage((s) => s.situations[s.language] ?? NONE);
  const [lesson, setLesson] = useState<SituationLesson | null>(null);
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<number | null>(null);
  const make = (text: string) => {
    setError(null); setStep('Starting...');
    languageExtras.situation(text, setStep).then((l) => { setLesson(l); setSaved(null); }).catch((e) => setError(String(e?.message || e))).finally(() => setStep(null));
  };
  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ExtraHeader title={lesson?.title ?? 'Tiny lesson for a moment'} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {!lesson ? (
          <>
            <StartBox testID="situation" label="What is the moment? Describe it in a few words and Atlas writes a tiny lesson for it." placeholder="For example: I lost my passport" ideas={IDEAS} button="Make my lesson" step={step} error={error} onGo={make} />
            {past.length > 0 && <Text style={styles.meta}>Earlier lessons</Text>}
            {past.map((l) => (
              <Card key={l.createdAt} testID={`situation-past-${l.createdAt}`}>
                <TouchableOpacity onPress={() => setLesson(l)} accessibilityRole="button"><Text style={styles.body}>{l.title}</Text><Text style={styles.meta}>{l.situation}</Text></TouchableOpacity>
                <TouchableOpacity onPress={() => languageExtras.remove('situations', l.createdAt)} accessibilityRole="button" accessibilityLabel={`Delete ${l.title}`}><Text style={styles.link}>Delete</Text></TouchableOpacity>
              </Card>
            ))}
          </>
        ) : (
          <>
            <Text style={styles.meta} testID="situation-note">{AI_NOTE}</Text>
            <Text style={styles.speaker}>Say this</Text>
            {lesson.phrases.map((p) => (
              <View key={p.t} style={styles.line} testID="situation-phrase">
                <View style={styles.progressRow}><View style={styles.pieceText}><Tappable text={p.t} style={styles.target} />{!!p.r && <Text style={styles.english}>{p.r}</Text>}</View><SayButton text={p.t} /></View>
                <Text style={styles.english}>{p.en}{p.when ? ` · ${p.when}` : ''}</Text>
              </View>
            ))}
            <Text style={styles.speaker}>Key words</Text>
            {lesson.words.map((w) => <Text key={w.t} style={styles.body}>{w.t} · <Text style={styles.english}>{w.en}</Text></Text>)}
            {lesson.exchange.length > 0 && <Text style={styles.speaker}>A short exchange</Text>}
            {lesson.exchange.map((x, i) => (
              <View key={`${x.who}-${i}`} style={styles.line}>
                <Text style={styles.speaker}>{x.who}</Text>
                <View style={styles.progressRow}><View style={styles.pieceText}><Tappable text={x.t} style={styles.target} /></View><SayButton text={x.t} /></View>
                <Text style={styles.english}>{x.en}</Text>
              </View>
            ))}
            {lesson.tips.map((t) => <Text key={t} style={styles.body}>{t}</Text>)}
            <Button title={saved === null ? 'Save the key words to My words' : saved ? `Saved ${saved} new word${saved === 1 ? '' : 's'}` : 'Already in My words'} variant="outline" disabled={saved !== null} onPress={() => setSaved(languageService.saveWords(lesson.words))} testID="situation-save" />
            <Button title="Another moment" variant="outline" onPress={() => setLesson(null)} testID="situation-another" />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

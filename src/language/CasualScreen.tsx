import React, { useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useThemedStyles } from '../theme';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { languageExtras } from './extras';
import { AI_NOTE, ExtraHeader, SayButton, StartBox } from './extraKit';
import { createStyles } from './ListeningScreen.styles';
import { useLanguage } from './store';
import { Tappable } from './Tappable';
import type { CasualChat } from './casual';

const NONE: CasualChat[] = []; // one shared empty list: a new [] on every read makes the store re-render forever
const IDEAS = ['Plans for the weekend', 'Complaining about the weather', 'Talking about a film', 'Running late'];

/** Casual talk: friends chatting the way people really speak, with a note on each informal expression. Tap a word for its meaning; reveal the English line by line. */
export const CasualScreen: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const past = useLanguage((s) => s.casuals[s.language] ?? NONE);
  const [chat, setChat] = useState<CasualChat | null>(null);
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState<Set<number>>(new Set());
  const make = (topic: string) => {
    setError(null); setStep('Starting...');
    languageExtras.casual(topic, setStep).then((c) => { setChat(c); setShown(new Set()); }).catch((e) => setError(String(e?.message || e))).finally(() => setStep(null));
  };
  const toggle = (i: number) => setShown((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ExtraHeader title={chat?.title ?? 'Casual talk'} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {!chat ? (
          <>
            <StartBox testID="casual" label="Listen in on two friends. Pick a topic, or leave it empty for a surprise." placeholder="A topic (optional)" ideas={IDEAS} button="Start the conversation" step={step} error={error} onGo={make} />
            {past.length > 0 && <Text style={styles.meta}>Earlier conversations</Text>}
            {past.map((c) => (
              <Card key={c.createdAt} testID={`casual-past-${c.createdAt}`}>
                <TouchableOpacity onPress={() => { setChat(c); setShown(new Set()); }} accessibilityRole="button"><Text style={styles.body}>{c.title}</Text></TouchableOpacity>
                <TouchableOpacity onPress={() => languageExtras.remove('casuals', c.createdAt)} accessibilityRole="button" accessibilityLabel={`Delete ${c.title}`}><Text style={styles.link}>Delete</Text></TouchableOpacity>
              </Card>
            ))}
          </>
        ) : (
          <>
            <Text style={styles.meta} testID="casual-note">Casual language changes by place and age. {AI_NOTE}</Text>
            {!!chat.setting && <Text style={styles.english}>{chat.setting}</Text>}
            {chat.lines.map((l, i) => (
              <View key={i} style={styles.line} testID="casual-line">
                <Text style={styles.speaker}>{l.speaker}</Text>
                <View style={styles.progressRow}><View style={styles.pieceText}><Tappable text={l.t} style={styles.target} />{!!l.r && <Text style={styles.english}>{l.r}</Text>}</View><SayButton text={l.t} /></View>
                <TouchableOpacity onPress={() => toggle(i)} accessibilityRole="button" testID={`casual-reveal-${i}`}><Text style={styles.link}>{shown.has(i) ? l.en : 'Show English'}</Text></TouchableOpacity>
              </View>
            ))}
            <Text style={styles.speaker}>Informal expressions</Text>
            {chat.slang.map((s) => (
              <View key={s.t} style={styles.line} testID="casual-slang">
                <Text style={styles.body}>{s.t}</Text>
                <Text style={styles.english}>{s.meaning}{s.note ? ` · ${s.note}` : ''}</Text>
              </View>
            ))}
            <Button title="Another conversation" variant="outline" onPress={() => setChat(null)} testID="casual-another" />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

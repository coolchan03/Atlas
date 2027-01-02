import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from './Button';
import { useAboutMe, MAX_MEMORIES } from '../stores/aboutMeStore';
import { splitProfileText, MAX_PROFILE_CHARS } from '../stores/profileImport';
import { summariseProfile } from '../stores/profileSummary';
import { completeSmallTask } from '../services/engines';
import { logIgnored } from '../utils/logIgnored';

const BUSY = 'The model is busy with a chat answer. Try again when it finishes.';

/** One long answer about you, such as the summary another assistant keeps. It is saved as many short facts; each chat uses the ones that fit the message. */
export const AboutImportCard: React.FC = () => {
  const { colors } = useTheme();
  const [text, setText] = useState('');
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const saveFacts = (facts: string[], how: string) => {
    if (!facts.length) { setResult('There is nothing to save yet. Paste or type your answer above.'); return; }
    const me = useAboutMe.getState();
    let added = 0; let known = 0; let noRoom = 0;
    for (const fact of facts) {
      if (useAboutMe.getState().memories.length >= MAX_MEMORIES) { noRoom += 1; continue; }
      if (me.addMemory(fact) === 'saved') added += 1; else known += 1;
    }
    setResult(`${how ? `${how} ` : ''}Saved ${added} facts.${known ? ` ${known} were already saved.` : ''}${noRoom ? ` ${noRoom} did not fit; remove some saved facts below and paste the rest again.` : ''}`);
    if (!noRoom) setText('');
  };

  /** Every sentence as it is written: nothing is left out, nothing is shortened. */
  const save = () => saveFacts(splitProfileText(text), '');

  /** The on-device model reads the text in pieces and writes the lasting facts. If it is busy or writes nothing usable, the text is split instead and the result says so. */
  const summarise = async () => {
    setBusy('Reading your answer…');
    try {
      const facts = await summariseProfile(
        text,
        (prompt) => completeSmallTask([{ id: `about-${Date.now()}`, role: 'user', content: prompt, timestamp: Date.now() }], BUSY),
        (done, total) => setBusy(`Summarising part ${Math.min(done + 1, total)} of ${total}…`),
      );
      if (facts) saveFacts(facts, 'Summarised by the model.');
      else saveFacts(splitProfileText(text), 'The model gave nothing usable, so every sentence was kept.');
    } catch (e) {
      saveFacts(splitProfileText(text), `${String((e as Error)?.message || e)} Every sentence was kept instead.`);
    } finally { setBusy(null); }
  };

  return (
    <View style={styles.card} testID="about-import">
      <Text style={[styles.title, { color: colors.text }]}>Tell Atlantis everything about you</Text>
      <Text style={[styles.note, { color: colors.textSecondary }]}>
        Paste one long answer: a summary from another assistant, a bio, anything. The model on this device condenses it into short facts you can read and remove below, or you can keep every sentence. Each chat uses only the facts that fit the message.
      </Text>
      <TextInput testID="about-import-text" value={text} onChangeText={(v) => setText(v.slice(0, MAX_PROFILE_CHARS))} multiline placeholder="Paste or write it here" placeholderTextColor={colors.textMuted}
        style={[styles.input, { borderColor: colors.border, color: colors.text }]}  accessibilityLabel="About you text to summarise" />
      <Button title={busy ?? 'Summarise and save'} onPress={() => { summarise().catch(logIgnored('about summarise')); }} disabled={!text.trim() || !!busy} testID="about-import-summarise" />
      <Button title="Save every sentence" onPress={save} disabled={!text.trim() || !!busy} testID="about-import-save" />
      {result ? <Text style={[styles.note, { color: colors.textSecondary }]} testID="about-import-result">{result}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { gap: SPACING.sm, marginTop: SPACING.md },
  title: { ...TYPOGRAPHY.h3 },
  note: { ...TYPOGRAPHY.bodySmall },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: 8, padding: SPACING.md, minHeight: 160, textAlignVertical: 'top' },
});

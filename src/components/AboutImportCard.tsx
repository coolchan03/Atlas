import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from './Button';
import { useAboutMe, MAX_MEMORIES } from '../stores/aboutMeStore';
import { splitProfileText, MAX_PROFILE_CHARS } from '../stores/profileImport';

/** One long answer about you, such as the summary another assistant keeps. It is saved as many short facts; each chat uses the ones that fit the message. */
export const AboutImportCard: React.FC = () => {
  const { colors } = useTheme();
  const [text, setText] = useState('');
  const [result, setResult] = useState<string | null>(null);

  const save = () => {
    const facts = splitProfileText(text);
    if (!facts.length) { setResult('There is nothing to save yet. Paste or type your answer above.'); return; }
    const me = useAboutMe.getState();
    let added = 0; let known = 0; let noRoom = 0;
    for (const fact of facts) {
      if (useAboutMe.getState().memories.length >= MAX_MEMORIES) { noRoom += 1; continue; }
      if (me.addMemory(fact) === 'saved') added += 1; else known += 1;
    }
    setResult(`Saved ${added} facts.${known ? ` ${known} were already saved.` : ''}${noRoom ? ` ${noRoom} did not fit; remove some saved facts below and paste the rest again.` : ''}`);
    if (!noRoom) setText('');
  };

  return (
    <View style={styles.card} testID="about-import">
      <Text style={[styles.title, { color: colors.text }]}>Tell Atlas everything about you</Text>
      <Text style={[styles.note, { color: colors.textSecondary }]}>
        Paste one long answer: a summary from another assistant, a bio, anything. It is cut into short facts you can read and remove below. Each chat uses only the facts that fit the message.
      </Text>
      <TextInput testID="about-import-text" value={text} onChangeText={(v) => setText(v.slice(0, MAX_PROFILE_CHARS))} multiline placeholder="Paste or write it here" placeholderTextColor={colors.textMuted}
        style={[styles.input, { borderColor: colors.border, color: colors.text }]} />
      <Button title="Save as facts" onPress={save} disabled={!text.trim()} testID="about-import-save" />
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

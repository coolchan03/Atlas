import React, { useState } from 'react';
import { ActivityIndicator, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import { Button } from '../components/Button';
import { createStyles } from './ListeningScreen.styles';
import { useLanguage } from './store';
import { speakVaried } from './voices';

/** The top bar of the three small language activities. */
export function ExtraHeader({ title }: { title: string }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const navigation = useNavigation<any>();
  return (
    <View style={styles.header}>
      <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton} accessibilityLabel="Back"><Icon name="arrow-left" size={20} color={colors.text} /></TouchableOpacity>
      <Text style={styles.title} numberOfLines={1}>{title}</Text>
    </View>
  );
}

/** A text box with a few ideas to tap, a go button, and the progress or the problem. */
export function StartBox({ label, placeholder, ideas, button, step, error, onGo, testID }: {
  label: string; placeholder: string; ideas: string[]; button: string; step: string | null; error: string | null; onGo: (text: string) => void; testID: string;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [text, setText] = useState('');
  return (
    <View testID={testID}>
      <Text style={styles.body}>{label}</Text>
      <TextInput value={text} onChangeText={setText} placeholder={placeholder} placeholderTextColor={colors.textMuted} style={styles.input} editable={!step} testID={`${testID}-input`} />
      {ideas.map((idea) => (
        <TouchableOpacity key={idea} onPress={() => setText(idea)} accessibilityRole="button"><Text style={styles.link}>{idea}</Text></TouchableOpacity>
      ))}
      <Button title={button} onPress={() => onGo(text)} disabled={!!step} testID={`${testID}-go`} />
      {!!step && <View style={styles.progressRow}><ActivityIndicator color={colors.primary} /><Text style={styles.meta}>{step}</Text></View>}
      {!!error && <Text style={styles.error} testID={`${testID}-error`}>{error}</Text>}
    </View>
  );
}

/** Reads a line aloud in the language being learned. */
export function SayButton({ text }: { text: string }) {
  const { colors } = useTheme();
  const code = useLanguage((s) => s.language);
  return (
    <TouchableOpacity onPress={() => speakVaried(text, code, 'extra')} accessibilityRole="button" accessibilityLabel="Hear it"><Icon name="volume-2" size={18} color={colors.primary} /></TouchableOpacity>
  );
}

export const AI_NOTE = 'Written by the AI on your phone, so it can be wrong. Check anything important with a teacher or a native speaker.';

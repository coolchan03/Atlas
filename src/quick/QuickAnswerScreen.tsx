/**
 * Quick answer: one question, a short answer that cites its web sources, links to each source, and a button to go
 * deeper in a full chat.
 */
import React, { useState } from 'react';
import { ActivityIndicator, Alert, Linking, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { Button } from '../components/Button';
import { useAppStore } from '../stores/appStore';
import { useChatStore } from '../stores/chatStore';
import { deeperStarter, liveQuickDeps, quickAnswer, citedSources, type QuickResult, type QuickDeps } from './quickAnswer';
import { CopyButton } from '../components/CopyButton';

interface QuickAnswerProps {
  deps?: QuickDeps;
  /** Windows Quick Ask window: open the answer in the main chat window instead of navigating here. */
  openInWorkspace?: (text: string) => void;
}

const QuickAnswerView: React.FC<QuickAnswerProps & { navigation?: any }> = ({ deps, openInWorkspace, navigation }) => {
  const styles = useThemedStyles(createStyles);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<QuickResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const ask = async () => {
    setBusy(true); setError(null); setResult(null);
    try { setResult(await quickAnswer(question, deps ?? liveQuickDeps())); } catch (e: any) { setError(String(e?.message ?? e)); } finally { setBusy(false); }
  };

  const deeper = () => {
    if (openInWorkspace) {
      if (!result) return;
      openInWorkspace(`${deeperStarter(question)}\n\n${result.answer}`.trim());
      return;
    }
    const app = useAppStore.getState();
    const modelId = app.activeModelId ?? app.downloadedModels[0]?.id;
    if (!modelId) { Alert.alert('No model', 'Download or pick a text model first.'); return; }
    const id = useChatStore.getState().createConversation(modelId, question.trim().slice(0, 60));
    navigation?.navigate('Chat', { conversationId: id, starter: deeperStarter(question) });
  };

  const sources = result ? citedSources(result.answer, result.sources) : [];
  return (
    <SafeAreaView style={styles.fill} edges={['top']}>
      <ScreenHeader title="Quick answer" />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" testID="quick-screen">
        <Text style={styles.hint}>Ask a short question. Atlantis searches the web first and answers in a few sentences with its sources.</Text>
        <TextInput value={question} onChangeText={setQuestion} placeholder="What do you want to know?" style={styles.input} returnKeyType="search" onSubmitEditing={() => { if (question.trim() && !busy) ask(); }} accessibilityLabel="Question" testID="quick-question" />
        <Button title="Answer" onPress={ask} disabled={!question.trim() || busy} testID="quick-ask" />
        {busy ? <ActivityIndicator testID="quick-busy" /> : null}
        {error ? <Text style={styles.error} testID="quick-error">{error}</Text> : null}
        {result ? (
          <View style={styles.card} testID="quick-result">
            <Text style={styles.answer} selectable>{result.answer}</Text>
            {sources.map((s) => (
              <TouchableOpacity key={s.url} accessibilityRole="link" onPress={() => Linking.openURL(s.url)} testID="quick-source">
                <Text style={styles.link} numberOfLines={1}>[{result.sources.indexOf(s) + 1}] {s.title}</Text>
              </TouchableOpacity>
            ))}
            <CopyButton text={[result.answer, ...sources.map((s) => `[${result.sources.indexOf(s) + 1}] ${s.title} ${s.url}`)].join('\n')} label="Copy answer and sources" testID="quick-copy" />
            <Button title="Go deeper in a chat" variant="secondary" onPress={deeper} testID="quick-deeper" />
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
};

const QuickAnswerWithNavigation: React.FC<QuickAnswerProps> = ({ deps }) => {
  const navigation = useNavigation<any>();
  return <QuickAnswerView deps={deps} navigation={navigation} />;
};

/** Quick answer screen, or the compact Quick Ask window when openInWorkspace is supplied. */
export const QuickAnswerScreen: React.FC<QuickAnswerProps> = (props) => (
  props.openInWorkspace ? <QuickAnswerView {...props} /> : <QuickAnswerWithNavigation deps={props.deps} />
);

const createStyles = (colors: ThemeColors) => ({
  fill: { flex: 1, backgroundColor: colors.background },
  body: { padding: SPACING.lg, gap: SPACING.sm },
  hint: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.md },
  card: { padding: SPACING.md, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: SPACING.sm },
  answer: { ...TYPOGRAPHY.body, color: colors.text },
  link: { ...TYPOGRAPHY.bodySmall, color: colors.primary },
  error: { ...TYPOGRAPHY.bodySmall, color: colors.error },
});

import React, { useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme, useThemedStyles, type ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { ScreenHeader } from '../components/ScreenHeader';
import { ErrorState } from '../components/ErrorState';
import { codeSandbox } from '../services/sandbox/codeSandbox';
import { codeSelection, useReportSelection } from '../tablet/askAbout';
import { useUnsavedInPane } from '../tablet/unsavedInPane';

const STARTER_CODE = 'console.log("hello from the sandbox");';

/** Runs JavaScript in the phone's sandbox: no network, no file access, and the output or error is shown below. */
export const CodeSandboxScreen: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [code, setCode] = useState(STARTER_CODE);
  const [output, setOutput] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [range, setRange] = useState<{ start: number; end: number } | null>(null);
  // On a tablet or unfolded foldable, the side panel can ask the assistant about this code (only what is selected).
  useReportSelection(codeSelection(code, range, output));
  // Code typed here is kept nowhere else, so closing its pane on a tablet asks first.
  useUnsavedInPane(code !== STARTER_CODE && code.trim() !== '', 'Code sandbox');

  const run = async () => {
    setBusy(true); setError(null); setOutput(null);
    try {
      const result = await codeSandbox.run(code);
      if (result.ok) setOutput(result.output || '(no output)');
      else setError(result.error || 'The code did not run.');
    } catch (e) {
      setError(String((e as Error)?.message || e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.fill} edges={embedded ? [] : ['top']}>
      {!embedded && <ScreenHeader title="Code sandbox" />}
      <ScrollView contentContainerStyle={styles.body} testID="code-sandbox-screen">
        <Text style={styles.hint}>Write JavaScript and run it. The code runs on this device only, with no network and no file access.</Text>
        <TextInput
          value={code}
          onChangeText={setCode}
          onSelectionChange={(e) => setRange(e.nativeEvent.selection)}
          multiline
          autoCapitalize="none"
          autoCorrect={false}
          placeholderTextColor={colors.textMuted}
          style={styles.editor}
          accessibilityLabel="JavaScript code"
          testID="code-sandbox-input"
        />
        <Button title={busy ? 'Running…' : 'Run'} disabled={busy || !code.trim()} onPress={() => { void run(); }} testID="code-sandbox-run" />
        {output !== null && <View style={styles.box} testID="code-sandbox-output"><Text style={styles.output}>{output}</Text></View>}
        {error !== null && <ErrorState message={error} testID="code-sandbox-error" />}
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) => ({
  fill: { flex: 1, backgroundColor: colors.background },
  body: { padding: SPACING.md, gap: SPACING.md },
  hint: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary },
  editor: { ...TYPOGRAPHY.body, minHeight: 200, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm, color: colors.text, textAlignVertical: 'top' as const },
  box: { borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm },
  output: { ...TYPOGRAPHY.body, color: colors.text },
});

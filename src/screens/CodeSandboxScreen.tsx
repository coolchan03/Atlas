import React, { useEffect, useState } from 'react';
import { Clipboard, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import RNFS from 'react-native-fs';
import { pick, types, isErrorWithCode, errorCodes } from '@react-native-documents/picker';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme, useThemedStyles, type ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { ScreenHeader } from '../components/ScreenHeader';
import { useWideLayout } from '../hooks/useWideLayout';
import { ErrorState } from '../components/ErrorState';
import { ActionGateNotice, useActionGate } from '../components/ActionGate';
import { useScreenGuard } from '../platform/actionReadiness';
import { runPlaygroundProgram, stopPlayground } from '../services/sandbox/playgroundRunner';
import {
  availablePlaygroundLanguages, getSandboxRuntimeStatus, type PlaygroundLanguage, type SandboxRuntimeStatus,
} from '../services/sandbox/runtimeStatus';
import { SANDBOX_LIMITS } from '../services/sandbox/sandboxPage';
import {
  MAX_SNIPPET_NAME, deleteSnippet, listSnippets, saveSnippet, type SandboxSnippet,
} from '../services/sandbox/snippets';
import { runSavedSuite } from '../services/sandbox/sandboxTools';
import { sourceExtension } from '../services/sandbox/languages';
import { safeFileName, saveText } from '../study/exportFiles';
import { useSandboxBackends } from '../services/sandbox/sandboxBackends';
import { useTestSuites } from '../services/sandbox/testSuites';
import { go } from '../shell/destinations';
import { codeSelection, useReportSelection } from '../tablet/askAbout';
import { useUnsavedInPane } from '../tablet/unsavedInPane';
import { logIgnored } from '../utils/logIgnored';
import { LanguagePicker, RuntimeNotes, SavedSuites, SnippetList } from './codeSandbox/SandboxPanels';
import { CopyButton } from '../components/CopyButton';
import { runKeyHandler } from '../utils/runKey';

const STARTER_CODE = 'console.log("hello from the sandbox");';
const NO_ENGINE: SandboxRuntimeStatus = { javascript: true, python: false, typescript: false };
const errorMessage = (error: unknown, fallback: string): string =>
  (error instanceof Error && error.message ? error.message : fallback);

const inlineStyles = StyleSheet.create({ note: { ...TYPOGRAPHY.meta } });

/** A small inline error with alert semantics, used for load and delete failures. */
const InlineError: React.FC<{ testID: string; message: string; color: string }> = ({ testID, message, color }) => (
  message ? <Text accessibilityRole="alert" testID={testID} style={[inlineStyles.note, { color }]}>{message}</Text> : null
);

/** Runs code in the sandbox on this device: JavaScript always, downloaded engines only when already installed. */
export const CodeSandboxScreen: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const { colors } = useTheme();
  const wide = useWideLayout(1000);
  const styles = useThemedStyles(createStyles);
  const [code, setCode] = useState(STARTER_CODE);
  const [stdin, setStdin] = useState('');
  const [language, setLanguage] = useState<PlaygroundLanguage>('javascript');
  const [runtime, setRuntime] = useState<SandboxRuntimeStatus>(NO_ENGINE);
  const [output, setOutput] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [range, setRange] = useState<{ start: number; end: number } | null>(null);
  const [snippets, setSnippets] = useState<SandboxSnippet[]>([]);
  const [snippetName, setSnippetName] = useState('');
  const [snippetNotice, setSnippetNotice] = useState('');
  const [snippetsError, setSnippetsError] = useState('');
  const [runtimeError, setRuntimeError] = useState('');
  const suites = useTestSuites((state) => state.suites);
  const online = useSandboxBackends((state) => state.onlineCompilers);
  const suiteNames = Object.keys(suites);
  // On a tablet or unfolded foldable, the side panel can ask the assistant about this code (only what is selected).
  useReportSelection(codeSelection(code, range, output));
  // Code typed here is kept nowhere else, so closing its pane on a tablet asks first.
  useUnsavedInPane(code !== STARTER_CODE && code.trim() !== '', 'Code sandbox');
  const screenGuard = useScreenGuard('CodeSandbox');

  useEffect(() => {
    let active = true;
    void getSandboxRuntimeStatus().then((status) => { if (active) { setRuntime(status); setRuntimeError(''); } })
      .catch(() => { if (active) setRuntimeError('Could not check the sandbox runtimes on this device.'); });
    void listSnippets().then((saved) => { if (active) { setSnippets(saved); setSnippetsError(''); } })
      .catch(() => { if (active) setSnippetsError('Could not load saved snippets.'); });
    return () => { active = false; };
  }, []);

  const refreshSnippets = async (): Promise<void> => {
    try { setSnippets(await listSnippets()); setSnippetsError(''); }
    catch { setSnippets([]); setSnippetsError('Could not load saved snippets.'); }
  };

  const chooseLanguage = (next: PlaygroundLanguage): void => {
    setLanguage(next);
    setOutput(null);
    setError(null);
  };

  const run = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setOutput(null);
    setSnippetNotice('');
    try {
      const result = await runPlaygroundProgram(language, code, stdin);
      if (result.ok) setOutput(result.output || '(no output)');
      else setError(result.error || 'The code did not run.');
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  const runSuite = async (name: string): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setOutput(null);
    try {
      setOutput(await runSavedSuite(name));
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  const stop = (): void => {
    stopPlayground();
  };
  const runAction = language === 'python' ? 'run-python' : language === 'typescript' ? 'run-typescript' : 'run-javascript';
  const offered = (id: PlaygroundLanguage) => availablePlaygroundLanguages(runtime, online).some((option) => option.id === id);
  const runGate = useActionGate({
    screen: 'CodeSandbox', action: runAction, onPress: run, disabled: busy || !code.trim(),
  });

  const pasteCode = async (): Promise<void> => {
    try {
      const pasted = await Clipboard.getString();
      if (!pasted) return;
      setCode(pasted.slice(0, SANDBOX_LIMITS.maxCodeChars));
      setError(null);
    } catch (e) {
      logIgnored('CodeSandboxScreen.tsx line 95')(e);
    }
  };

  const importFile = async (): Promise<void> => {
    try {
      const [file] = await pick({ mode: 'open', type: [types.plainText, types.allFiles], allowMultiSelection: false });
      if (!file) return;
      if (file.size != null && file.size > SANDBOX_LIMITS.maxCodeChars * 4) throw new Error('That file is too large for a code snippet.');
      const path = decodeURIComponent(file.uri).replace(/^file:\/\//, '');
      const text = await RNFS.readFile(path, 'utf8');
      setCode(text.slice(0, SANDBOX_LIMITS.maxCodeChars));
      setError(null);
    } catch (e) {
      if (isErrorWithCode(e) && e.code === errorCodes.OPERATION_CANCELED) return;
      setError(String((e as Error)?.message ?? e));
    }
  };

  const saveFile = async (): Promise<void> => {
    try {
      const saved = await saveText(safeFileName(snippetName.trim() || 'code', sourceExtension(language)), code);
      if (saved) setSnippetNotice(`Saved as ${saved}.`);
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    }
  };

  const saveCurrentSnippet = async (): Promise<void> => {
    try {
      const result = await saveSnippet({ name: snippetName, language, code, input: stdin });
      if (!result.ok) { setSnippetNotice(result.error); return; }
      setSnippetName('');
      setSnippetNotice(`Saved "${result.snippet.name}" on this device.`);
      await refreshSnippets();
    } catch (e) {
      setSnippetNotice(errorMessage(e, 'Could not save the snippet.'));
    }
  };

  const loadSnippet = (snippet: SandboxSnippet): void => {
    const allowed = offered(snippet.language);
    const nextLanguage: PlaygroundLanguage = allowed ? snippet.language : 'javascript';
    setCode(snippet.code);
    setStdin(snippet.input);
    setLanguage(nextLanguage);
    setOutput(null);
    setError(null);
    setSnippetNotice(allowed || snippet.language === 'javascript'
      ? `Loaded "${snippet.name}".`
      : `Loaded "${snippet.name}" as JavaScript because ${snippet.language} is not installed on this device.`);
  };

  const removeSnippet = async (id: string): Promise<void> => {
    try {
      await deleteSnippet(id);
      await refreshSnippets();
    } catch (e) {
      setSnippetNotice(errorMessage(e, 'Could not delete the snippet.'));
    }
  };

  if (screenGuard.checked && !screenGuard.allowed) {
    return (
      <SafeAreaView style={styles.fill} edges={embedded ? [] : ['top']}>
        {!embedded && <ScreenHeader title="Code sandbox" />}
        <View style={styles.body} testID="code-sandbox-blocked">
          <ActionGateNotice message={screenGuard.notice || screenGuard.reason} testID="code-sandbox-blocked-notice" />
        </View>
      </SafeAreaView>
    );
  }
  return (
    <SafeAreaView style={styles.fill} edges={embedded ? [] : ['top']}>
      {!embedded && <ScreenHeader title="Code sandbox" />}
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.body, wide.column]} testID="code-sandbox-screen">
        <InlineError testID="code-sandbox-runtime-error" message={runtimeError} color={colors.error} />
        <RuntimeNotes runtime={runtime} onOpenSettings={() => go('SandboxBackend')} />
        <LanguagePicker runtime={runtime} online={online} value={language} onChange={chooseLanguage} />
        <TextInput
          value={code}
          onChangeText={setCode}
          onSelectionChange={(e) => setRange(e.nativeEvent.selection)}
          onKeyPress={runKeyHandler(() => { if (!busy && code.trim()) runGate.onPress(); })}
          multiline
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={SANDBOX_LIMITS.maxCodeChars}
          placeholderTextColor={colors.textMuted}
          style={styles.editor}
          accessibilityLabel="Code to run"
          testID="code-sandbox-input"
        />
        <View style={styles.buttonRow}>
          <Button title="Paste" variant="outline" size="small" onPress={() => { void pasteCode(); }} testID="code-sandbox-paste" />
          <Button title="Import file" variant="outline" size="small" onPress={() => { void importFile(); }} testID="code-sandbox-import" />
          <Button title="Save to file" variant="outline" size="small" disabled={!code.trim()} onPress={() => { void saveFile(); }} testID="code-sandbox-export" />
        </View>
        <Text style={[styles.label, { color: colors.textSecondary }]}>Input the program reads</Text>
        <TextInput
          value={stdin}
          onChangeText={setStdin}
          multiline
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={SANDBOX_LIMITS.maxCodeChars}
          placeholder="Optional input text"
          placeholderTextColor={colors.textMuted}
          style={styles.stdin}
          accessibilityLabel="Program input"
          testID="code-sandbox-stdin"
        />
        <View style={styles.buttonRow}>
          <Button title={busy ? 'Running…' : 'Run'} disabled={busy || !code.trim()} onPress={runGate.onPress} testID="code-sandbox-run" />
          <Button title="Stop" variant="secondary" disabled={!busy} onPress={stop} testID="code-sandbox-stop" />
          <Button title="Clear output" variant="ghost" size="small" disabled={output === null && error === null}
            onPress={() => { setOutput(null); setError(null); }} testID="code-sandbox-clear" />
        </View>
        <ActionGateNotice message={runGate.notice} testID="code-sandbox-run-gate" />
        {output !== null && (
          <View style={styles.box} testID="code-sandbox-output">
            <Text style={styles.output} selectable accessibilityLiveRegion="polite">{output}</Text>
            <CopyButton text={output} label="Copy output" testID="code-sandbox-copy-output" />
          </View>
        )}
        {error !== null && <ErrorState message={error} testID="code-sandbox-error" />}
        <View style={[styles.card, { borderColor: colors.border }]} testID="code-sandbox-snippets">
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Saved snippets</Text>
          <Text style={[styles.note, { color: colors.textSecondary }]}>
            Snippets stay on this device only. They are not restored from a backup and are not synced.
          </Text>
          <View style={styles.saveRow}>
            <TextInput
              value={snippetName}
              onChangeText={setSnippetName}
              maxLength={MAX_SNIPPET_NAME}
              placeholder="Snippet name"
              placeholderTextColor={colors.textMuted}
              style={styles.nameInput}
              accessibilityLabel="Snippet name"
              testID="code-sandbox-snippet-name"
            />
            <Button title="Save snippet" variant="secondary" size="small" onPress={() => { void saveCurrentSnippet(); }} testID="code-sandbox-snippet-save" />
          </View>
          {snippetNotice ? <Text accessibilityLiveRegion="polite" testID="code-sandbox-snippet-notice" style={[styles.note, { color: colors.textSecondary }]}>{snippetNotice}</Text> : null}
          <InlineError testID="code-sandbox-snippets-error" message={snippetsError} color={colors.error} />
          <SnippetList snippets={snippets} onLoad={loadSnippet} onDelete={(id) => { void removeSnippet(id); }} />
        </View>
        {suiteNames.length > 0 ? (
          <SavedSuites names={suiteNames} busy={busy} onRun={(name) => { void runSuite(name); }} />
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) => ({
  fill: { flex: 1, backgroundColor: colors.background },
  body: { padding: SPACING.md, gap: SPACING.md },
  label: { ...TYPOGRAPHY.label },
  note: { ...TYPOGRAPHY.meta, marginTop: 2 },
  sectionTitle: { ...TYPOGRAPHY.h3 },
  editor: { ...TYPOGRAPHY.body, minHeight: 200, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm, color: colors.text, textAlignVertical: 'top' as const, fontFamily: 'monospace' },
  stdin: { ...TYPOGRAPHY.bodySmall, minHeight: 72, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm, color: colors.text, textAlignVertical: 'top' as const },
  buttonRow: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.sm, alignItems: 'center' as const },
  box: { borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm },
  output: { ...TYPOGRAPHY.body, color: colors.text, fontFamily: 'monospace' },
  card: { borderWidth: 1, borderRadius: 10, padding: SPACING.sm, gap: SPACING.xs },
  saveRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm, flexWrap: 'wrap' as const },
  nameInput: { ...TYPOGRAPHY.bodySmall, flexGrow: 1, minWidth: 160, minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: SPACING.sm, color: colors.text },
});

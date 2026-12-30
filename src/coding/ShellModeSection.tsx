import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { shellAvailable } from '../services/tools/shellTool';
import { DEFAULT_ALLOWED, useShellPolicy, type ShellMode } from '../services/tools/shellPolicy';

const MODES: { id: ShellMode; label: string; meta: string }[] = [
  { id: 'deny', label: 'Off', meta: 'No command runs.' },
  { id: 'ask', label: 'Ask', meta: 'Every chat asks before it can run commands.' },
  { id: 'allowlist', label: 'Allow list', meta: 'Only the programs listed below run, and no chaining.' },
  { id: 'full', label: 'Full', meta: 'Any command runs once the chat is allowed. Commands that wipe a drive or power off the PC are still refused.' },
];

/** Windows only: how much the shell tool may do on this computer. Hidden on Android and the web, where there is no shell. */
export const ShellModeSection: React.FC = () => {
  const { colors } = useTheme();
  const mode = useShellPolicy((s) => s.mode);
  const allowed = useShellPolicy((s) => s.allowed);
  const [text, setText] = useState(allowed.join(', '));
  const folders = useShellPolicy((s) => s.folders ?? []);
  const [folderText, setFolderText] = useState(folders.join('\n'));
  if (!shellAvailable()) return null;
  const current = MODES.find((m) => m.id === mode) ?? MODES[1];
  const saveList = () => useShellPolicy.getState().setAllowed(text.split(/[,\n]/));
  const saveFolders = () => useShellPolicy.getState().setFolders(folderText.split(/\n/));
  return (
    <View style={styles.wrap} testID="shell-mode">
      <Text style={[styles.title, { color: colors.text }]}>Shell commands</Text>
      <View style={styles.row}>
        {MODES.map((m) => (
          <Button key={m.id} title={m.label} variant={m.id === mode ? 'primary' : 'outline'} size="small" onPress={() => useShellPolicy.getState().setMode(m.id)} testID={`shell-mode-${m.id}`} />
        ))}
      </View>
      <Text style={[styles.meta, { color: colors.textSecondary }]} testID="shell-mode-meta">{current.meta}</Text>
      {mode === 'allowlist' && (
        <>
          <TextInput accessibilityLabel="Allowed commands, one per line" value={text} onChangeText={setText} onBlur={saveList} multiline autoCapitalize="none" autoCorrect={false}
            style={[styles.input, { color: colors.text, borderColor: colors.border }]} testID="shell-allow-list" />
          <View style={styles.row}>
            <Button title="Save list" size="small" onPress={saveList} testID="shell-allow-save" />
            <Button title="Reset list" variant="outline" size="small" onPress={() => { setText(DEFAULT_ALLOWED.join(', ')); useShellPolicy.getState().setAllowed(DEFAULT_ALLOWED); }} testID="shell-allow-reset" />
          </View>
        </>
      )}
      <Text style={[styles.meta, { color: colors.textSecondary }]}>Folders commands may run in, one per line. Leave empty to allow any folder.</Text>
      <TextInput value={folderText} onChangeText={setFolderText} onBlur={saveFolders} multiline autoCapitalize="none" autoCorrect={false}
        placeholder={'C:\\Users\\me\\projects'} placeholderTextColor={colors.textMuted}
        style={[styles.input, { color: colors.text, borderColor: colors.border }]} testID="shell-folders" />
      <Button title="Save folders" size="small" onPress={saveFolders} testID="shell-folders-save" />
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3 },
  meta: { ...TYPOGRAPHY.bodySmall },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: 8, padding: SPACING.sm, minHeight: 64 },
});

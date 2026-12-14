import React, { useState } from 'react';
import { StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { chooseWorkFolder, useWorkFolder, workFolderAvailable } from './workFolder';
import { useGitSteps } from './gitSteps';

/** Windows only: the folder coding chats run their commands in. Hidden on Android and the web, where there is no folder dialog. */
export const WorkFolderSection: React.FC = () => {
  const { colors } = useTheme();
  const folder = useWorkFolder((s) => s.folder);
  const clear = useWorkFolder((s) => s.clear);
  const afterEdit = useWorkFolder((s) => s.afterEdit);
  const setAfterEdit = useWorkFolder((s) => s.setAfterEdit);
  const [check, setCheck] = useState(afterEdit);
  const gitSteps = useGitSteps((s) => s.enabled);
  const [error, setError] = useState<string | null>(null);
  if (!workFolderAvailable()) return null;
  const choose = () => { setError(null); chooseWorkFolder().catch((e) => setError(String((e as Error)?.message || e))); };
  return (
    <View style={styles.wrap} testID="work-folder">
      <Text style={[styles.title, { color: colors.text }]}>Work folder</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]} testID="work-folder-path">
        {folder || 'None chosen. Commands run in your home folder.'}
      </Text>
      <Button title={folder ? 'Choose another folder' : 'Choose a folder'} onPress={choose} testID="work-folder-choose" />
      {!!folder && <Button title="Clear" onPress={clear} testID="work-folder-clear" />}
      {!!error && <Text style={[styles.meta, { color: colors.error }]}>{error}</Text>}
      <Text style={[styles.title, { color: colors.text }]}>Check after every edit</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>
        A command that runs in the work folder after each coding change, such as npm run lint or npx tsc --noEmit. When it fails, the coder gets one try to fix what it reports. It asks before running, like any command.
      </Text>
      <TextInput
        value={check}
        onChangeText={setCheck}
        onEndEditing={() => setAfterEdit(check)}
        placeholder="npm run lint"
        placeholderTextColor={colors.textMuted}
        style={[styles.input, { color: colors.text, borderColor: colors.border }]}
        accessibilityLabel="Check after every edit"
        testID="after-edit-check"
      />
      <Button title="Save check" onPress={() => setAfterEdit(check)} disabled={check.trim() === afterEdit} testID="after-edit-save" />
      <View style={styles.row}>
        <View style={styles.fill}>
          <Text style={[styles.label, { color: colors.text }]}>Git steps</Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>
            In a work folder that is a git repo: a branch for each coding chat, a commit for each step with only the files Atlas wrote, and a pull request only when you approve it. Atlas asks once per folder, and never merges.
          </Text>
        </View>
        <Switch value={gitSteps} onValueChange={(on) => useGitSteps.getState().setEnabled(on)} accessibilityLabel="Git steps" testID="git-steps-switch" />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3 },
  meta: { ...TYPOGRAPHY.bodySmall },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  fill: { flex: 1 },
  label: { ...TYPOGRAPHY.body },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: 8, padding: SPACING.sm },
});

import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { chooseWorkFolder, useWorkFolder, workFolderAvailable } from './workFolder';

/** Windows only: the folder coding chats run their commands in. Hidden on Android and the web, where there is no folder dialog. */
export const WorkFolderSection: React.FC = () => {
  const { colors } = useTheme();
  const folder = useWorkFolder((s) => s.folder);
  const clear = useWorkFolder((s) => s.clear);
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
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3 },
  meta: { ...TYPOGRAPHY.bodySmall },
});

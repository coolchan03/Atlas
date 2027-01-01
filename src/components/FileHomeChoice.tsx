/** The one choice of where made files are kept. Changing it takes the files along. */
import React, { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { changeFileHome, useFileHome, type FileHome } from '../atlasTools/fileHome';
import { folderAccessNow, requestAllFiles, workspaceDir } from '../atlasTools/deviceTools';

const CHOICES: { id: FileHome; label: string; about: string }[] = [
  { id: 'app', label: 'Inside Atlantis', about: 'Private to the app. Removed if you uninstall it.' },
  { id: 'folder', label: 'Documents/Atlas', about: 'Shows in your phone\'s Files app and stays if you uninstall.' },
];

export const FileHomeChoice: React.FC<{ granted: boolean }> = ({ granted }) => {
  const { colors } = useTheme();
  const place = useFileHome((s) => s.place);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  // Asking for the folder records the first choice, so the screen shows what this phone does today.
  useEffect(() => { workspaceDir().catch(() => undefined); }, [granted]);

  const move = async (to: FileHome) => {
    setBusy(true);
    try { setNote(await changeFileHome(to, await folderAccessNow())); }
    catch { setNote('The files could not be moved. They are still where they were.'); }
    finally { setBusy(false); }
  };
  const choose = async (to: FileHome) => {
    if (to === place || busy) return;
    if (!(await folderAccessNow()).granted) {
      setNote('Turn on All files access, then choose Documents/Atlas.');
      requestAllFiles().catch(() => undefined);
      return;
    }
    Alert.alert('Move your files?', to === 'app' ? 'Everything in Documents/Atlas moves inside Atlantis.' : 'The files inside Atlantis move to Documents/Atlas.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Move', onPress: () => { move(to); } },
    ]);
  };

  return (
    <View style={[styles.box, { borderTopColor: colors.border }]} testID="file-home">
      <Text style={[styles.title, { color: colors.text }]}>Where the files Atlantis makes are kept</Text>
      {CHOICES.map((c) => {
        const on = c.id === place;
        return (
          <TouchableOpacity key={c.id} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => { choose(c.id); }} testID={`file-home-${c.id}`}
            style={[styles.choice, { borderColor: on ? colors.primary : colors.border }]} accessibilityLabel={c.label}>
            <Text style={[styles.title, { color: on ? colors.primary : colors.text }]}>{c.label}</Text>
            <Text style={[styles.meta, { color: colors.textSecondary }]}>{c.about}</Text>
          </TouchableOpacity>
        );
      })}
      {place === 'folder' && !granted ? <Text style={[styles.meta, { color: colors.error }]} testID="file-home-waiting">All files access is off. New files wait inside Atlantis and move to Documents/Atlas when it is back on.</Text> : null}
      {note ? <Text style={[styles.meta, { color: colors.textSecondary }]} testID="file-home-note">{note}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  box: { borderTopWidth: 1, paddingTop: SPACING.md, gap: SPACING.sm },
  choice: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, gap: SPACING.xs },
  title: { ...TYPOGRAPHY.body },
  meta: { ...TYPOGRAPHY.meta },
});

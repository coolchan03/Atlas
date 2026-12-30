/** What can be done with a screen's records from the Connect menu: show them to a model, save them to a file, load a file back. */
import React, { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import RNFS from 'react-native-fs';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useTheme } from '../theme';
import { saveToPhone } from '../study/exportFiles';
import { pickTextFile } from '../utils/pickTextFile';
import { ConnectRow } from './ConnectRow';
import { describeRecords, loadRecords, parseRecordsFile, readRecords } from './screenRecords';

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const NOTHING = 'There is nothing saved on this screen yet.';

export const RecordRows: React.FC<{ route: string; projectId?: string; onAsk: (records: string) => void }> = ({ route, projectId, onAsk }) => {
  const { colors } = useTheme();
  const [message, setMessage] = useState('');
  const run = (work: () => Promise<string>) => () => {
    setMessage('');
    work().then(setMessage, (error) => setMessage(String((error as Error)?.message || error)));
  };
  const ask = run(async () => {
    const text = describeRecords(await readRecords(route, projectId));
    if (!text) return NOTHING;
    onAsk(text);
    return '';
  });
  const save = run(async () => {
    const file = await readRecords(route, projectId);
    if (!describeRecords(file)) return NOTHING;
    const day = file.createdAt.slice(0, 10);
    const name = await saveToPhone(`Atlantis-${route}-${day}.json`, 'application/json', (path) => RNFS.writeFile(path, JSON.stringify(file, null, 2), 'utf8'));
    return name ? `Saved as ${name}. The file is not locked, so anyone who has it can read it.` : '';
  });
  const load = run(async () => {
    const picked = await pickTextFile(MAX_FILE_BYTES);
    if (!picked) return '';
    const changed = await loadRecords(route, parseRecordsFile(picked.text));
    return changed ? 'Loaded. What was in the file is now here, and nothing was removed.' : 'Everything in that file is already here.';
  });
  return (
    <>
      <ConnectRow icon="file-text" label="Ask about what is saved here" testID="connect-records-ask" onPress={ask} />
      <ConnectRow icon="download" label="Save to a file" testID="connect-records-save" onPress={save} />
      <ConnectRow icon="upload" label="Load from a file" testID="connect-records-load" onPress={load} />
      {!!message && <Text style={[styles.message, { color: colors.text }]} testID="connect-records-message">{message}</Text>}
    </>
  );
};

const styles = StyleSheet.create({ message: { ...TYPOGRAPHY.bodySmall, paddingVertical: SPACING.xs } });

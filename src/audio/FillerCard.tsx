import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { clock } from '../atlasRecorder/transcript';
import type { FillerSearch } from './service';

interface Extras { phrases: boolean; repeats: boolean }
interface Props { search: FillerSearch | null; searching: number | null; cut: boolean; extras: Extras; on: { find: () => void; toggleCut: () => void; extras: (e: Extras) => void } }

/** Finding "um" and "uh" word by word, and choosing whether to cut them. Shows every one found so the person can check. */
export const FillerCard: React.FC<Props> = ({ search, searching, cut, extras, on }) => {
  const { colors } = useTheme();
  const text = { color: colors.text, ...TYPOGRAPHY.body };
  const meta = { color: colors.textMuted, ...TYPOGRAPHY.meta };
  const found = search?.wordByWord ? search.fillers : [];
  return (
    <Card title="Fillers" testID="audio-fillers">
      <Text style={meta}>Atlas listens word by word and finds "um" and "uh". Speech models sometimes leave these out of the text, so some may be missed; every one it finds is listed so you can check.</Text>
      <View style={styles.row}>
        <Button title="Also repeated words" size="small" variant="outline" active={extras.repeats} onPress={() => on.extras({ ...extras, repeats: !extras.repeats })} testID="audio-extra-repeats" />
        <Button title='Also "you know", "I mean"' size="small" variant="outline" active={extras.phrases} onPress={() => on.extras({ ...extras, phrases: !extras.phrases })} testID="audio-extra-phrases" />
      </View>
      <Button title={searching === null ? 'Find filler words' : `Listening ${Math.round(searching * 100)}%`} disabled={searching !== null} variant="outline" onPress={on.find} testID="audio-find-fillers" />
      {search && !search.wordByWord && <Text style={{ color: colors.error, ...TYPOGRAPHY.bodySmall }} testID="audio-not-words">The speech model gave whole sentences, not single words with times, so filler words cannot be cut safely on this device. The other edits still work.</Text>}
      {search?.wordByWord && found.length === 0 && <Text style={meta} testID="audio-no-fillers">No filler words found.</Text>}
      {found.length > 0 && (
        <View testID="audio-filler-list">
          <Text style={text}>{found.length} found. {cut ? 'They will be cut.' : 'They will be kept.'}</Text>
          <Text style={meta}>{found.slice(0, 12).map((f) => `${f.text.replace(/[,.]$/, '')} (${clock(Math.round(f.start))})`).join(', ')}{found.length > 12 ? ', ...' : ''}</Text>
          <Button title={cut ? 'Keep them instead' : 'Cut them'} size="small" variant="ghost" onPress={on.toggleCut} testID="audio-cut-toggle" />
        </View>
      )}
    </Card>
  );
};

const styles = StyleSheet.create({ row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm } });

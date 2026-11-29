import React, { useState } from 'react';
import { Alert, StyleSheet, Text } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../theme';
import { TYPOGRAPHY } from '../constants';
import { Button, Card } from '../components';
import { askForNotifications } from '../schedule/alarms';
import { shareItem } from '../utils/shareItem';
import { makeMeetingPack, type MeetingPack } from '../meetings/pack';
import type { Recording } from './store';

/** One tap: minutes, review cards, reminders for dated items and a follow-up email, all made on this phone from the transcript. */
export const MeetingPackCard: React.FC<{ rec: Recording }> = ({ rec }) => {
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const [pack, setPack] = useState<MeetingPack | null>(null);
  if (!rec.utterances?.length) return null;
  const meta = { color: colors.textSecondary, ...TYPOGRAPHY.bodySmall };
  const run = (): void => {
    try { const p = makeMeetingPack(rec); setPack(p); if (p.remindersSet) void askForNotifications(); } catch (e) { Alert.alert('Could not finish', String((e as Error).message)); }
  };
  const n = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;
  return (
    <Card title="Meeting to everything" subtitle="Minutes, review cards, reminders and a follow-up email, from what was said. Nothing is sent anywhere." testID="recording-pack">
      <Button title={pack ? 'Make them again' : 'Do it all'} size="small" onPress={run} testID="pack-run" />
      {pack && (
        <>
          <Text style={meta} testID="pack-result">
            Minutes saved ({n(pack.actionItems, 'action item', 'action items')} found). {n(pack.cardsAdded, 'review card', 'review cards')} added. {n(pack.remindersSet, 'reminder', 'reminders')} set.
          </Text>
          <Button title="See it in My items" size="small" variant="outline" onPress={() => navigation.navigate('MyItems')} testID="pack-open" />
          <Text style={[{ color: colors.text }, styles.email]} testID="pack-email">{`${pack.email.subject}\n\n${pack.email.body}`}</Text>
          <Button title="Share the email" size="small" variant="outline" onPress={() => { void shareItem({ title: pack.email.subject, text: `${pack.email.subject}\n\n${pack.email.body}` }); }} testID="pack-share" />
        </>
      )}
    </Card>
  );
};

const styles = StyleSheet.create({ email: { ...TYPOGRAPHY.bodySmall } });

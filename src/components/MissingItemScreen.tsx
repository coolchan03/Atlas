/**
 * What a detail screen shows when the thing it was opened for is gone (deleted, or a stale link):
 * the screen's header with a back arrow, a plain reason, and a button back to where the list lives.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../theme';
import { ScreenHeader } from './ScreenHeader';
import { EmptyState } from './EmptyState';

interface Props {
  /** The screen's own title, so the header matches the screen the person expected. */
  title: string;
  icon: string;
  /** Short heading, such as "This team was deleted". */
  heading: string;
  body: string;
}

export const MissingItemScreen: React.FC<Props> = ({ title, icon, heading, body }) => {
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const back = () => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Main'));
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title={title} onBack={back} />
      <View style={styles.center}>
        <EmptyState icon={icon} title={heading} body={body} action={{ label: 'Go back', onPress: back }} testID="missing-item" />
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, justifyContent: 'center' },
});

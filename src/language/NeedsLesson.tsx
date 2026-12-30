/** Shown when a puzzle is opened from search, with no lesson to take its words from. */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { Button } from '../components/Button';

export const NeedsLesson: React.FC<{ title: string }> = ({ title }) => {
  const { colors } = useTheme();
  const navigation = useNavigation<{ navigate: (route: string) => void }>();
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title={title} />
      <View style={styles.body}>
        <Text style={[styles.text, { color: colors.textSecondary }]}>A puzzle uses the words from a lesson. Open a language lesson, then choose its puzzle.</Text>
        <Button title="Open language lessons" onPress={() => navigation.navigate('Language')} testID="needs-lesson-open" />
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md },
  text: { ...TYPOGRAPHY.body },
});

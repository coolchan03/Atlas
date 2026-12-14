/**
 * The how-to steps (push and pull code, update a repo, build the APK or Windows app, publish a site), with the commands ready to
 * copy. They sit inside the GitHub screen, where the code lives; the how_to tool gives the agent the same text.
 */
import React, { useEffect } from 'react';
import { Clipboard, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../theme';
import { FONTS, SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { HOW_TO_TOPICS } from './howToGuide';

export const HowToSection: React.FC = () => {
  const { colors } = useTheme();
  return (
    <View style={styles.body} testID="howto-section">
      {HOW_TO_TOPICS.map((t) => (
        <View key={t.id} style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`howto-${t.id}`}>
          <Text style={[styles.heading, { color: colors.text }]}>{t.title}</Text>
          {t.steps.map((s, i) => <Text key={s} style={[styles.text, { color: colors.textSecondary }]}>{i + 1}. {s}</Text>)}
          {t.commands ? (
            <>
              <Text style={[styles.mono, { color: colors.text, borderColor: colors.border }]} selectable>{t.commands}</Text>
              <Button title="Copy commands" size="small" variant="outline" onPress={() => Clipboard.setString(t.commands ?? '')} />
            </>
          ) : null}
        </View>
      ))}
    </View>
  );
};

/** The old How-to address, kept so a saved shortcut still works: it opens the GitHub screen, where the steps now are. */
export const HowToRedirect: React.FC = () => {
  const navigation = useNavigation<any>();
  useEffect(() => { navigation.replace('GitHub'); }, [navigation]);
  return null;
};

const styles = StyleSheet.create({
  body: { gap: SPACING.md },
  card: { borderWidth: 1, borderRadius: 12, padding: SPACING.md, gap: SPACING.xs },
  heading: { ...TYPOGRAPHY.h3 },
  text: { ...TYPOGRAPHY.bodySmall },
  mono: { ...TYPOGRAPHY.meta, fontFamily: FONTS.mono, borderWidth: 1, borderRadius: 8, padding: SPACING.sm, marginTop: SPACING.xs },
});

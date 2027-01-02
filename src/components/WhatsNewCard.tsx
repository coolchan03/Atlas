import React, { useEffect, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { ATLAS_REPO, SPACING, TYPOGRAPHY } from '../constants';
import { Button } from './Button';
import { appVersionLabel } from '../utils/appVersion';
import { checkWhatsNew, dismissWhatsNew, type WhatsNewRelease } from '../services/whatsNew';
import { logIgnored } from '../utils/logIgnored';

/** Shown on Home once after an update, with the notes for the installed version. */
export function WhatsNewCard() {
  const { colors } = useTheme();
  const [notice, setNotice] = useState<{ release: WhatsNewRelease; currentLabel: string } | null>(null);
  useEffect(() => {
    let alive = true;
    checkWhatsNew(appVersionLabel())
      .then((result) => { if (alive && result.show && result.release) setNotice({ release: result.release, currentLabel: result.currentLabel }); })
      .catch((error) => logIgnored('WhatsNewCard.tsx check')(error));
    return () => { alive = false; };
  }, []);
  if (!notice) return null;
  const dismiss = () => {
    const label = notice.currentLabel;
    setNotice(null);
    dismissWhatsNew(label).catch((error) => logIgnored('WhatsNewCard.tsx dismiss')(error));
  };
  const openNotes = () => { void Linking.openURL(`https://github.com/${ATLAS_REPO}/releases`).catch((error) => logIgnored('WhatsNewCard.tsx open')(error)); };
  return (
    <View testID="whats-new-card" style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{notice.release.title}</Text>
      {notice.release.highlights.map((line) => (
        <Text key={line} style={[styles.line, { color: colors.textSecondary }]}>• {line}</Text>
      ))}
      <View style={styles.actions}>
        <Button title="See all changes" size="small" variant="outline" onPress={openNotes} testID="whats-new-open-notes" />
        <Button title="Dismiss" size="small" variant="ghost" onPress={dismiss} testID="whats-new-dismiss" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACING.sm, padding: SPACING.md, borderWidth: 1, borderRadius: 12, marginBottom: SPACING.lg },
  title: { ...TYPOGRAPHY.h3 },
  line: { ...TYPOGRAPHY.bodySmall },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
});

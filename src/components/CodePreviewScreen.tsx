import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from './ScreenHeader';
import { Button } from './Button';
import { CodePreview } from './CodePreview';

export interface CodePreviewParams { language: 'html' | 'css'; code: string }

/** A full-screen view of an HTML or CSS snippet: the rendered preview, or the source text, with a toggle between them. */
export const CodePreviewScreen: React.FC<{ route?: { params?: CodePreviewParams } }> = ({ route }) => {
  const styles = useThemedStyles(createStyles);
  const [showSource, setShowSource] = useState(false);
  const language = route?.params?.language === 'css' ? 'css' : 'html';
  const code = route?.params?.code ?? '';

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScreenHeader title={`${language.toUpperCase()} preview`} />
      <View style={styles.toggle}>
        <Button title="Preview" variant={showSource ? 'secondary' : 'primary'} onPress={() => setShowSource(false)} testID="preview-tab" />
        <Button title="Source" variant={showSource ? 'primary' : 'secondary'} onPress={() => setShowSource(true)} testID="source-tab" />
      </View>
      {showSource ? (
        <ScrollView style={styles.body} testID="preview-source">
          <Text style={styles.source}>{code}</Text>
        </ScrollView>
      ) : (
        <View style={styles.body}>
          <CodePreview language={language} code={code} height={600} />
          <Text style={styles.note}>Scripts are off in this preview.</Text>
        </View>
      )}
    </SafeAreaView>
  );
};

const createStyles = (c: ThemeColors) => ({
  container: { flex: 1, backgroundColor: c.background },
  toggle: { flexDirection: 'row' as const, gap: SPACING.sm, paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm },
  body: { flex: 1, paddingHorizontal: SPACING.lg },
  source: { ...TYPOGRAPHY.body, color: c.text, fontFamily: 'Menlo' },
  note: { ...TYPOGRAPHY.meta, color: c.textSecondary, marginTop: SPACING.sm },
});

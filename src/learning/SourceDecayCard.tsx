import React, { useState } from 'react';
import { View, Text, TextInput } from 'react-native';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { useSourceDecay } from './sourceDecayStore';
import { VERDICT_TEXT } from './sourceLinkCheck';
import { logIgnored } from '../utils/logIgnored';

/** Cited web pages and whether they still exist. Off by default; the person switches the link check on first. */
export const SourceDecayCard: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const { optIn, urls, results, setOptIn, addUrl, removeUrl, checkAll } = useSourceDecay();
  const [draft, setDraft] = useState('');
  const [checking, setChecking] = useState(false);
  const check = () => {
    setChecking(true);
    checkAll().catch(logIgnored('check source links')).finally(() => setChecking(false));
  };
  return (
    <View style={styles.card} testID="source-decay">
      <Text style={styles.title}>Source links</Text>
      <Text style={styles.meta}>{optIn ? 'The link check is on. Each check asks each page once for its status.' : 'The link check is off. Turn it on to ask the pages whether they still exist.'}</Text>
      <Button title={optIn ? 'Turn link check off' : 'Turn link check on'} variant="outline" onPress={() => setOptIn(!optIn)} testID="source-decay-toggle" />
      <View style={styles.row}>
        <TextInput value={draft} onChangeText={setDraft} placeholder="https://" placeholderTextColor={styles.meta.color} autoCapitalize="none" autoCorrect={false} style={styles.input} accessibilityLabel="Web address to check" testID="source-decay-input" />
        <Button title="Add" variant="outline" onPress={() => { addUrl(draft); setDraft(''); }} testID="source-decay-add" />
      </View>
      {urls.map((url) => (
        <View key={url} style={styles.item} testID="source-decay-item">
          <Text style={styles.body} numberOfLines={1}>{url}</Text>
          <Text style={styles.meta} testID="source-decay-result">{results[url] ? VERDICT_TEXT[results[url].verdict] : 'Not checked yet'}</Text>
          <Button title="Remove" variant="ghost" onPress={() => removeUrl(url)} testID="source-decay-remove" />
        </View>
      ))}
      <Button title={checking ? 'Checking' : 'Check links now'} disabled={!optIn || checking || urls.length === 0} onPress={check} testID="source-decay-check" />
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  card: { padding: SPACING.md, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3, color: colors.text },
  body: { ...TYPOGRAPHY.body, color: colors.text },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm },
  input: { ...TYPOGRAPHY.body, color: colors.text, flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm },
  item: { gap: SPACING.xs, paddingTop: SPACING.sm },
});

import React, { useState } from 'react';
import { Linking, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { fetchPublicLeads, type LeadSearch } from './fetchPublicLeads';

const SOURCE_LABEL = { reddit: 'Reddit', craigslist: 'Craigslist' } as const;

/** Looks for public posts that match what the business does. Each lead shows where it came from. Nothing is sent. */
export const LeadsCard: React.FC = () => {
  const styles = useThemedStyles(makeStyles);
  const [query, setQuery] = useState('');
  const [area, setArea] = useState('');
  const [result, setResult] = useState<LeadSearch | null>(null);
  const [busy, setBusy] = useState(false);
  const search = async () => {
    setBusy(true);
    setResult(await fetchPublicLeads(query.trim(), area.trim() || 'newyork'));
    setBusy(false);
  };
  return (
    <View style={styles.card} testID="leads-card">
      <Text style={styles.title}>Business leads</Text>
      <Text style={styles.hint}>Searches public posts only. The app never contacts anyone; you decide whether to reach out.</Text>
      <TextInput value={query} onChangeText={setQuery} placeholder="What your business does, for example: bookkeeping for trades"
        style={styles.input} accessibilityLabel="Lead search" testID="leads-query" />
      <TextInput value={area} onChangeText={setArea} placeholder="Craigslist area, for example: newyork (optional)"
        style={styles.input} accessibilityLabel="Craigslist area" testID="leads-area" />
      <Button title={busy ? 'Searching' : 'Search public posts'} onPress={search} disabled={busy || query.trim() === ''} testID="leads-search" />
      {result ? (
        <View style={styles.list}>
          {result.failed.length > 0 ? <Text style={styles.hint} testID="leads-failed">Could not read: {result.failed.join(', ')}</Text> : null}
          {result.leads.length === 0 ? <Text style={styles.hint} testID="leads-empty">No public posts matched.</Text> : null}
          {result.leads.map((lead) => (
            <TouchableOpacity key={lead.url} onPress={() => Linking.openURL(lead.url)} accessibilityRole="link" testID={`lead-${lead.id}`} style={styles.lead}>
              <Text style={styles.leadTitle}>{lead.title}</Text>
              <Text style={styles.hint}>From {SOURCE_LABEL[lead.source]}. Open it to read the post.</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}
    </View>
  );
};

const makeStyles = (colors: ThemeColors) => ({
  card: { gap: SPACING.sm, padding: SPACING.md, borderWidth: 1, borderColor: colors.border, borderRadius: 8 },
  title: { ...TYPOGRAPHY.h2, color: colors.text },
  hint: { ...TYPOGRAPHY.meta, color: colors.textMuted },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 6, padding: SPACING.sm },
  list: { gap: SPACING.sm },
  lead: { gap: SPACING.xs, paddingVertical: SPACING.xs },
  leadTitle: { ...TYPOGRAPHY.body, color: colors.text },
});

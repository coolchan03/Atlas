import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { createLeadWatch, defaultLeadQuery, formatLeadLines, leadSourceLabel, runLeadSearch, type LeadKind } from './runLeadSearch';
import { useLeads, type StoredLead } from './leadStore';

interface Props {
  kind?: LeadKind;
  projectId?: string;
  defaultQuery?: string;
}

const EMPTY: StoredLead[] = [];
const TITLES: Record<LeadKind, string> = { clients: 'Find clients online', jobs: 'Find job leads online' };
const SEARCH_LABEL: Record<LeadKind, string> = { clients: 'Search public posts for clients', jobs: 'Search public posts for jobs' };

/**
 * Searches public posts and listings for clients or jobs, saves new leads, and turns one into a practice client,
 * a sales prospect or a job application. It never logs in, never sends and never contacts anyone.
 */
export const LeadsCard: React.FC<Props> = ({ kind = 'jobs', projectId, defaultQuery = '' }) => {
  const styles = useThemedStyles(makeStyles);
  const [query, setQuery] = useState(defaultQuery);
  const edited = useRef(false);
  const [area, setArea] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [failed, setFailed] = useState<string[] | null>(null);
  const [lastQuery, setLastQuery] = useState('');
  const known = useLeads((s) => s.byProject[projectId || 'device'] ?? EMPTY);
  const leads = useMemo(() => known.filter((l) => l.status !== 'dismissed'), [known]);

  useEffect(() => {
    if (edited.current) return;
    const suggestion = defaultQuery.trim() || defaultLeadQuery(kind, projectId);
    if (suggestion) setQuery((q) => (q.trim() ? q : suggestion));
  }, [defaultQuery, kind, projectId]);

  const changeQuery = (text: string) => { edited.current = true; setQuery(text); };

  const search = async () => {
    const text = query.trim() || defaultQuery.trim() || defaultLeadQuery(kind, projectId);
    if (!text) { setMsg(kind === 'jobs' ? 'Add roles or places in What you want from a job first, or type words to search for.' : 'Type who you want as clients, for example: bookkeeping for trades.'); return; }
    setBusy(true); setMsg(''); setFailed(null);
    try {
      const result = await runLeadSearch({ query: text, kind, area: area.trim(), projectId });
      setLastQuery(result.query);
      setFailed(result.failed);
      setMsg(result.found.length
        ? `Found ${result.found.length} public leads (${result.fresh.length} new). Nothing was sent.`
        : 'No public posts matched. Try other words or a Craigslist area.');
    } catch (e) {
      setMsg((e as Error).message || 'The search could not run.');
    } finally { setBusy(false); }
  };

  const saveLead = (lead: StoredLead) => {
    const { runLeadTool } = require('./leadTool') as typeof import('./leadTool');
    void runLeadTool({ action: 'save', id: lead.id, kind, as: kind === 'jobs' ? 'job' : 'client' }, projectId)
      .then((text) => setMsg(text))
      .catch((e: Error) => setMsg(e.message || 'The lead could not be saved.'));
  };

  const dismiss = (lead: StoredLead) => useLeads.getState().setStatus(lead.id, 'dismissed', projectId);

  const watch = () => {
    const text = query.trim() || defaultQuery.trim() || defaultLeadQuery(kind, projectId);
    setMsg(createLeadWatch({ query: text, kind, area: area.trim(), projectId }));
  };

  return (
    <View style={styles.card} testID="leads-card">
      <Text style={styles.title}>{TITLES[kind]}</Text>
      <Text style={styles.hint}>Searches public posts and listings on Reddit, Hacker News, Craigslist (with an area){kind === 'jobs' ? ', Remotive job listings' : ''} and public web search results (including public Facebook and LinkedIn pages indexed by search). It does not log in, does not read private groups, and never sends outreach automatically. Any outreach needs a connected account and a draft you approve.</Text>
      <TextInput value={query} onChangeText={changeQuery} placeholder={kind === 'jobs' ? 'Job words, for example: remote customer support' : 'Who you want as clients, for example: bookkeeping for trades'}
        style={styles.input} accessibilityLabel="Lead search" testID="leads-query" />
      <TextInput value={area} onChangeText={setArea} placeholder="Craigslist area, for example: newyork (optional)"
        style={styles.input} accessibilityLabel="Craigslist area" testID="leads-area" />
      <View style={styles.buttons}>
        <Button title={busy ? 'Searching' : SEARCH_LABEL[kind]} onPress={search} disabled={busy} testID="leads-search" />
        <Button title="Check every morning at 8" variant="outline" onPress={watch} disabled={busy} testID="leads-watch" />
      </View>
      {msg ? <Text style={styles.hint} testID="leads-message">{msg}</Text> : null}
      {failed && failed.length > 0 ? <Text style={styles.hint} testID="leads-failed">Could not read: {failed.join(', ')}</Text> : null}
      {leads.length > 0 && lastQuery ? <Text style={styles.hint} testID="leads-count">{`${leads.length} saved leads.`}</Text> : null}
      {lastQuery && leads.length === 0 && !busy ? <Text style={styles.hint} testID="leads-empty">No public posts matched.</Text> : null}
      {lastQuery && leads.length > 12 ? (
        <Text style={styles.hint} testID="leads-more">{formatLeadLines(leads.slice(12), 20)}</Text>
      ) : null}
      {leads.map((lead) => {
        const status = lead.status === 'saved' ? `Saved${lead.savedAs ? ` as ${lead.savedAs}` : ''}` : 'New';
        return (
          <View key={lead.id} style={styles.lead} testID={`lead-${lead.id}`}>
            <TouchableOpacity onPress={() => { void Linking.openURL(lead.url); }} accessibilityRole="link" testID={`lead-open-${lead.id}`}>
              <Text style={styles.leadTitle}>{lead.title}</Text>
              <Text style={styles.hint}>{`From ${leadSourceLabel(lead.source)}${lead.source === 'web' ? ` (${lead.place})` : lead.place ? ` · ${lead.place}` : ''}. Open it to read the post.`}</Text>
              {lead.snippet ? <Text style={styles.snippet}>{lead.snippet}</Text> : null}
            </TouchableOpacity>
            <View style={styles.buttons}>
              <Button title={status === 'New' ? (kind === 'jobs' ? 'Save as job' : 'Save as client') : status} size="small" variant={status === 'New' ? 'primary' : 'outline'}
                disabled={status !== 'New' || known.length === 0} onPress={() => saveLead(lead)} testID={`lead-save-${lead.id}`} />
              <Button title="Dismiss" size="small" variant="outline" onPress={() => dismiss(lead)} testID={`lead-dismiss-${lead.id}`} />
            </View>
          </View>
        );
      })}
    </View>
  );
};

const makeStyles = (colors: ThemeColors) => ({
  card: { gap: SPACING.sm, padding: SPACING.md, borderWidth: 1, borderColor: colors.border, borderRadius: 8 },
  title: { ...TYPOGRAPHY.h2, color: colors.text },
  hint: { ...TYPOGRAPHY.meta, color: colors.textMuted },
  snippet: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 6, padding: SPACING.sm },
  buttons: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  lead: { gap: SPACING.xs, paddingVertical: SPACING.xs, borderTopWidth: 1, borderTopColor: colors.border },
  leadTitle: { ...TYPOGRAPHY.body, color: colors.text },
});

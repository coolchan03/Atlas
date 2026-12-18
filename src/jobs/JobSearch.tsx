/**
 * Find jobs: a short quiz (positions, pay, where, location), suggested job titles from the answers and the resume on file,
 * then web listings for those titles. The person saves the listings they want as job applications.
 */
import React, { useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { useResumeFiles } from '../resume/resumeStore';
import { newJob } from './jobs';
import { useJobs } from './jobStore';
import { PAY_OPTIONS, PLACE_OPTIONS, listingPosting, searchListings, suggestTitles, type JobListing, type JobQuiz, type PayType, type WorkPlace } from './jobSearch';

const EMPTY_QUIZ: JobQuiz = { positions: '', pay: 'any', place: 'any', location: '' };

export const JobSearch: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const resumes = useResumeFiles((s) => s.files);
  const [open, setOpen] = useState(false);
  const [quiz, setQuiz] = useState<JobQuiz>(EMPTY_QUIZ);
  const [titles, setTitles] = useState<string[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [listings, setListings] = useState<JobListing[] | null>(null);
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<'titles' | 'search' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (kind: 'titles' | 'search', work: () => Promise<void>) => {
    setBusy(kind); setError(null);
    try { await work(); } catch (e) { setError(e instanceof Error ? e.message : 'That did not work. Try again.'); } finally { setBusy(null); }
  };
  const suggest = () => run('titles', async () => {
    const found = await suggestTitles(quiz, resumes[0]?.text ?? '');
    setTitles(found); setPicked(found); setListings(null);
  });
  const toggle = (title: string) => setPicked((p) => (p.includes(title) ? p.filter((t) => t !== title) : [...p, title]));
  const search = () => run('search', async () => {
    setListings(await searchListings(picked, quiz));
    setSaved(new Set());
  });
  const save = (listing: JobListing, index: number) => {
    const job = newJob({ posting: listingPosting(listing), title: listing.title, link: listing.url });
    if (!useJobs.getState().add(job)) { setError('The list is full. Remove some jobs first.'); return; }
    setSaved((s) => new Set(s).add(String(index)));
  };

  if (!open) return <Button title="Find jobs" variant="outline" onPress={() => setOpen(true)} testID="jobs-find" />;

  return (
    <View style={styles.card} testID="jobs-search">
      <Text style={styles.title}>Find jobs</Text>
      <Text style={styles.label}>What positions do you want?</Text>
      <TextInput value={quiz.positions} onChangeText={(t) => setQuiz({ ...quiz, positions: t })} placeholder="e.g. bookkeeper, accounts payable" style={styles.input} accessibilityLabel="Positions" testID="jobs-quiz-positions" />
      <Text style={styles.label}>Pay</Text>
      <View style={styles.chips}>
        {PAY_OPTIONS.map((o) => <Chip key={o.id} label={o.label} on={quiz.pay === o.id} onPress={() => setQuiz({ ...quiz, pay: o.id as PayType })} testID={`jobs-quiz-pay-${o.id}`} styles={styles} />)}
      </View>
      <Text style={styles.label}>Where</Text>
      <View style={styles.chips}>
        {PLACE_OPTIONS.map((o) => <Chip key={o.id} label={o.label} on={quiz.place === o.id} onPress={() => setQuiz({ ...quiz, place: o.id as WorkPlace })} testID={`jobs-quiz-place-${o.id}`} styles={styles} />)}
      </View>
      <Text style={styles.label}>Town or region (optional)</Text>
      <TextInput value={quiz.location} onChangeText={(t) => setQuiz({ ...quiz, location: t })} style={styles.input} accessibilityLabel="Location" testID="jobs-quiz-location" />
      <Button title={busy === 'titles' ? 'Suggesting' : 'Suggest job titles'} onPress={suggest} disabled={!!busy || !quiz.positions.trim()} testID="jobs-quiz-titles" />
      {titles ? (
        <>
          <Text style={styles.label}>Titles to search for</Text>
          <View style={styles.chips}>
            {titles.map((t) => <Chip key={t} label={t} on={picked.includes(t)} onPress={() => toggle(t)} testID={`jobs-title-${t}`} styles={styles} />)}
          </View>
          <Button title={busy === 'search' ? 'Searching' : 'Search for listings'} onPress={search} disabled={!!busy || picked.length === 0} testID="jobs-search-go" />
        </>
      ) : null}
      {listings ? listings.map((l, i) => (
        <View key={l.url} style={styles.listing} testID={`jobs-listing-${i}`}>
          <Text style={styles.name}>{l.heading}</Text>
          <Text style={styles.meta}>{`${l.title} · ${l.url}`}</Text>
          <Text style={styles.text}>{l.snippet}</Text>
          {saved.has(String(i)) ? <Text style={styles.meta} testID={`jobs-listing-saved-${i}`}>Saved to your applications.</Text> : (
            <Button title="Save as a job" variant="outline" size="small" onPress={() => save(l, i)} testID={`jobs-listing-save-${i}`} />
          )}
        </View>
      )) : null}
      {error ? <Text style={styles.error} testID="jobs-search-error">{error}</Text> : null}
    </View>
  );
};

const Chip: React.FC<{ label: string; on: boolean; onPress: () => void; testID: string; styles: ReturnType<typeof createStyles> }> = ({ label, on, onPress, testID, styles }) => (
  <TouchableOpacity onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected: on }} style={[styles.chip, on && styles.chipOn]} testID={testID}>
    <Text style={on ? styles.chipTextOn : styles.chipText}>{label}</Text>
  </TouchableOpacity>
);

const createStyles = (colors: ThemeColors) => ({
  card: { gap: SPACING.sm, padding: SPACING.md, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  title: { ...TYPOGRAPHY.h3, color: colors.text },
  label: { ...TYPOGRAPHY.label, color: colors.textMuted, marginTop: SPACING.xs },
  text: { ...TYPOGRAPHY.body, color: colors.textSecondary },
  name: { ...TYPOGRAPHY.body, color: colors.text },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  error: { ...TYPOGRAPHY.bodySmall, color: colors.error },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm },
  chips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  chip: { paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, borderRadius: 14, borderWidth: 1, borderColor: colors.border },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  chipTextOn: { ...TYPOGRAPHY.bodySmall, color: colors.background },
  listing: { gap: SPACING.xs, paddingTop: SPACING.sm, borderTopWidth: 1, borderTopColor: colors.border },
});

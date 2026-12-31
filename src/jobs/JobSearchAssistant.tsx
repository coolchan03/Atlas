/**
 * Job search assistant: turns a plain request into an editable saved search, runs it through a configured
 * provider or Google browser links, verifies leads and shows ranking reasons before saving one to the job list.
 */
import { DraftTextInput } from '../components/DraftTextInput';
import React, { useState } from 'react';
import { Clipboard, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Button } from '../components/Button';
import { useThemedStyles } from '../theme/useThemedStyles';
import { useJobs } from './jobStore';
import { useResumeFiles } from '../resume/resumeStore';
import { useAboutMe } from '../stores/aboutMeStore';
import { useJobAssistant, type SearchResultRecord } from './assistant/assistantStore';
import { getJobAssistantDeps } from './jobAssistantRuntime';
import { buildCandidateProfile } from './assistant/applicationProfile';
import { prepareApplicationPacketForJob } from './assistant/applicationWorkflow';
import { createAssistantStyles } from './assistantUi';
import {
  describeSavedSearch, editSavedSearch, makeExampleSearch, parseSearchRequest,
  validateSavedSearch,
} from './assistant/searchFilters';
import {
  FILTER_FIELDS, FILTER_LABELS, type FilterField, type FilterUnknown, type SavedSearchFilters, type SavedSearchRun,
  type VerifiedOpening,
} from './assistant/searchTypes';
import { SOURCE_GROUP_LABELS, defaultSourceCatalog, type JobSource } from './assistant/sources';
import { runSavedSearch } from './assistant/search';
import { applyDealBreakers, candidatesFromSearchRun, openingToJobRecord, rankOpenings, verifyLeads } from './assistant/leads';
import type { Job } from './jobs';
import { openExternalUrl } from '../services/externalLink';
import { localDay } from '../utils/localDay';

/** Fields that currently hold a value in a saved search. */
export function presentFilterFields(filters: SavedSearchFilters): FilterField[] {
  const out: FilterField[] = [];
  if (filters.titles.length) out.push('titles');
  if (filters.responsibilities.length) out.push('responsibilities');
  if (filters.minimumPay !== undefined) out.push('minimumPay');
  if (filters.locations.length) out.push('locations');
  if (filters.remoteStates.length) out.push('remoteStates');
  if (filters.workArrangements.length) out.push('workArrangements');
  if (filters.hybridLocations.length) out.push('hybridLocations');
  if (filters.commutingDistanceMiles !== undefined) out.push('commutingDistance');
  if (filters.seniority.length) out.push('seniority');
  if (filters.employerSizes.length) out.push('employerSizes');
  if (filters.industries.length) out.push('industries');
  if (filters.exclusions.length) out.push('exclusions');
  if (filters.postingAgeDays !== undefined) out.push('postingAge');
  if (filters.preferDirectEmployers) out.push('directEmployers');
  return out;
}

/** Patch that moves one present field between deal breaker and preference. */
export function hardTogglePatch(filters: SavedSearchFilters, field: FilterField): Pick<SavedSearchFilters, 'dealBreakers' | 'preferences'> {
  const isHard = filters.dealBreakers.includes(field);
  const dealBreakers = FILTER_FIELDS.filter((item) => (item === field ? !isHard : filters.dealBreakers.includes(item)));
  const preferences = FILTER_FIELDS.filter((item) => (item === field ? isHard : filters.preferences.includes(item)));
  return { dealBreakers, preferences };
}

const splitList = (value: string): string[] => value.split(',').map((item) => item.trim()).filter(Boolean);
const numberOrUndefined = (value: string): number | undefined => {
  const parsed = Number(value.replace(/[^0-9.]/g, ''));
  return value.trim() && Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
};

function statusLine(opening: VerifiedOpening): string {
  if (opening.status === 'verified-open') return 'Checked open';
  const reason = opening.statusReason ? `: ${opening.statusReason}` : '';
  return `Not confirmed open (${opening.status}${reason})`;
}

function payLine(opening: VerifiedOpening): string {
  if (!opening.pay) return 'Pay not stated';
  if (opening.pay.raw) return opening.pay.raw;
  const currency = opening.pay.currency ? `${opening.pay.currency} ` : '$';
  const low = opening.pay.min ?? opening.pay.max ?? 0;
  const high = opening.pay.max ?? opening.pay.min ?? 0;
  const range = low === high ? low.toLocaleString('en-US') : `${low.toLocaleString('en-US')} - ${high.toLocaleString('en-US')}`;
  const period = opening.pay.period === 'hour' ? ' per hour' : opening.pay.period === 'year' ? ' per year' : '';
  return `${currency}${range}${period}`;
}

const reasonSummary = (opening: VerifiedOpening): string => {
  const ranking = opening.ranking;
  if (!ranking) return '';
  const parts: string[] = [];
  if (ranking.matched.length) parts.push(`Matched: ${ranking.matched.join(', ')}`);
  if (ranking.gaps.length) parts.push(`Gaps: ${ranking.gaps.join(', ')}`);
  if (ranking.uncertain.length) parts.push(`Uncertain: ${ranking.uncertain.join(', ')}`);
  return parts.join('. ');
};

interface OpeningCardProps {
  opening: VerifiedOpening;
  saved: boolean;
  onSave: (opening: VerifiedOpening) => void;
  onOpen: (url: string) => void;
  failed?: string[];
}

const OpeningCard: React.FC<OpeningCardProps> = ({ opening, saved, onSave, onOpen, failed }) => {
  const styles = useThemedStyles(createAssistantStyles);
  const link = opening.applicationUrl ?? opening.sources[0]?.url;
  const reasons = reasonSummary(opening);
  const checked = opening.dateChecked ? localDay(new Date(opening.dateChecked)) : 'not checked';
  const hard = failed?.length ? failed.join(' ') : '';
  return (
    <View style={styles.divider} testID={`job-lead-${opening.id}`}>
      <Text style={styles.body}>{opening.title} at {opening.employer}</Text>
      <Text style={styles.hint} testID={`job-lead-status-${opening.id}`}>{statusLine(opening)}</Text>
      <Text style={styles.hint}>{opening.location ?? 'Location not stated'} · {payLine(opening)}</Text>
      {opening.locationRestrictionUnknown ? <Text style={styles.hint}>Location restrictions are unknown.</Text> : null}
      {opening.fuzzyMatch ? <Text style={styles.error}>{opening.reviewNote ?? 'Possible duplicate. Check before you apply.'}</Text> : null}
      <Text style={styles.hint}>{opening.sources.length} source{opening.sources.length === 1 ? '' : 's'} · checked {checked}</Text>
      {reasons ? <Text style={styles.bodySecondary} testID={`job-lead-reasons-${opening.id}`}>{reasons}</Text> : null}
      {hard ? <Text style={styles.error} testID={`job-lead-hard-${opening.id}`}>Hard limit: {hard}</Text> : null}
      {link ? (
        <View style={styles.row}>
          <Button title="Open posting" variant="outline" size="small" onPress={() => onOpen(link)} testID={`job-lead-open-${opening.id}`} />
          {failed?.length ? null : <Button title={saved ? 'Saved' : 'Save to my jobs'} size="small" disabled={saved} onPress={() => onSave(opening)} testID={`job-lead-save-${opening.id}`} />}
        </View>
      ) : null}
    </View>
  );
};

const LabeledInput: React.FC<{
  label: string; value: string; onChangeText: (value: string) => void; testID: string;
  placeholder?: string; numeric?: boolean; multiline?: boolean;
}> = ({ label, value, onChangeText, testID, placeholder, numeric, multiline }) => {
  const styles = useThemedStyles(createAssistantStyles);
  return (
    <>
      <Text style={styles.label}>{label}</Text>
      <DraftTextInput value={value} onChange={onChangeText} style={[styles.input, multiline && styles.multi]} placeholder={placeholder}
        keyboardType={numeric ? 'numeric' : 'default'} testID={testID} />
    </>
  );
};

const HardChips: React.FC<{ present: FilterField[]; filters: SavedSearchFilters; onToggle: (field: FilterField) => void }> = ({ present, filters, onToggle }) => {
  const styles = useThemedStyles(createAssistantStyles);
  return (
    <View style={styles.chips}>
      {present.map((field) => {
        const hard = filters.dealBreakers.includes(field);
        return (
          <TouchableOpacity key={field} onPress={() => onToggle(field)} accessibilityRole="button" accessibilityState={{ selected: hard }}
            style={[styles.chip, hard && styles.chipOn]} testID={`job-search-hard-${field}`}>
            <Text style={hard ? styles.chipTextOn : styles.chipText}>{hard ? 'Must: ' : 'Prefer: '}{FILTER_LABELS[field]}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const ArrangementChips: React.FC<{ filters: SavedSearchFilters; onArrangement: (value: SavedSearchFilters['workArrangements'][number]) => void; onDirect: () => void }> = ({ filters, onArrangement, onDirect }) => {
  const styles = useThemedStyles(createAssistantStyles);
  const choices = [
    { value: 'remote' as const, label: 'Remote' }, { value: 'hybrid' as const, label: 'Hybrid' }, { value: 'onsite' as const, label: 'On-site' },
  ];
  const labelFor = (value: SavedSearchFilters['workArrangements'][number]): string => choices.find((item) => item.value === value)?.label ?? value;
  return (
    <View style={styles.chips}>
      {choices.map((choice) => {
        const on = filters.workArrangements.includes(choice.value);
        return (
          <TouchableOpacity key={choice.value} onPress={() => onArrangement(choice.value)} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
            style={[styles.chip, on && styles.chipOn]} testID={`job-search-arrangement-${choice.value}`}>
            <Text style={on ? styles.chipTextOn : styles.chipText}>{labelFor(choice.value)}</Text>
          </TouchableOpacity>
        );
      })}
      <TouchableOpacity onPress={onDirect} accessibilityRole="checkbox" accessibilityState={{ checked: filters.preferDirectEmployers }}
        style={[styles.chip, filters.preferDirectEmployers && styles.chipOn]} testID="job-search-direct">
        <Text style={filters.preferDirectEmployers ? styles.chipTextOn : styles.chipText}>Prefer direct employer applications</Text>
      </TouchableOpacity>
    </View>
  );
};

const SourceGroups: React.FC<{ sources: JobSource[]; onToggle: (id: string) => void }> = ({ sources, onToggle }) => {
  const styles = useThemedStyles(createAssistantStyles);
  return (
    <>
      {(['direct-listing', 'other-platform', 'public-sector', 'lead-board'] as const).map((group) => (
        <View key={group}>
          <Text style={styles.hint}>{SOURCE_GROUP_LABELS[group]}</Text>
          <View style={styles.chips}>
            {sources.filter((source) => source.group === group).map((source) => (
              <TouchableOpacity key={source.id} onPress={() => onToggle(source.id)} accessibilityRole="checkbox" accessibilityState={{ checked: source.confirmed }}
                style={[styles.chip, source.confirmed && styles.chipOn]} testID={`job-source-${source.id}`}>
                <Text style={source.confirmed ? styles.chipTextOn : styles.chipText}>{source.confirmed ? '✓ ' : ''}{source.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      ))}
    </>
  );
};

interface Summary { hard: string[]; soft: string[]; unknown: FilterUnknown[] }

const SearchEditor: React.FC<{
  filters: SavedSearchFilters;
  summary: Summary;
  sources: JobSource[];
  present: FilterField[];
  busy: boolean;
  onUpdate: (patch: Partial<SavedSearchFilters>) => void;
  onToggleSource: (id: string) => void;
  onRun: () => void;
}> = ({ filters, summary, sources, present, busy, onUpdate, onToggleSource, onRun }) => {
  const styles = useThemedStyles(createAssistantStyles);
  const hardText = summary.hard.join(' · ');
  const softText = summary.soft.join(' · ');
  const unknownText = summary.unknown.map((item) => item.message).join(' ');
  return (
    <View style={styles.divider} testID="job-search-editor">
      <Text style={styles.label}>Search request</Text>
      <Text style={styles.hint}>{filters.rawRequest ?? ''}</Text>
      <Text style={styles.label}>Must meet (deal breakers)</Text>
      <Text style={styles.body} testID="job-search-hard-lines">{hardText || 'None yet. Tap a field below to make it a deal breaker.'}</Text>
      <Text style={styles.label}>Preferences</Text>
      <Text style={styles.bodySecondary} testID="job-search-soft-lines">{softText || 'None yet.'}</Text>
      <Text style={styles.label}>Unknown</Text>
      <Text style={styles.hint} testID="job-search-unknown-lines">{unknownText}</Text>
      <LabeledInput label="Job titles (comma separated)" value={filters.titles.join(', ')} onChangeText={(value) => onUpdate({ titles: splitList(value) })} testID="job-search-titles" />
      <LabeledInput label="Locations (comma separated)" value={filters.locations.join(', ')} onChangeText={(value) => onUpdate({ locations: splitList(value) })} testID="job-search-locations" />
      <LabeledInput label="Hybrid locations (comma separated)" value={filters.hybridLocations.join(', ')} onChangeText={(value) => onUpdate({ hybridLocations: splitList(value) })} testID="job-search-hybrid-locations" />
      <LabeledInput label="Responsibilities (comma separated)" value={filters.responsibilities.join(', ')} onChangeText={(value) => onUpdate({ responsibilities: splitList(value) })} testID="job-search-responsibilities" />
      <LabeledInput label="Minimum pay" value={filters.minimumPay === undefined ? '' : String(filters.minimumPay)} placeholder="Leave blank if you would rather not say"
        numeric onChangeText={(value) => onUpdate({ minimumPay: numberOrUndefined(value), payCurrency: 'USD' })} testID="job-search-minimum-pay" />
      <LabeledInput label="Exclusions (comma separated)" value={filters.exclusions.join(', ')} onChangeText={(value) => onUpdate({ exclusions: splitList(value) })} testID="job-search-exclusions" />
      <LabeledInput label="Posting age limit (days)" value={filters.postingAgeDays === undefined ? '' : String(filters.postingAgeDays)} placeholder="No limit"
        numeric onChangeText={(value) => onUpdate({ postingAgeDays: numberOrUndefined(value) })} testID="job-search-posting-age" />
      <ArrangementChips filters={filters} onArrangement={(value) => onUpdate({ workArrangements: filters.workArrangements.includes(value) ? filters.workArrangements.filter((item) => item !== value) : [...filters.workArrangements, value] })} onDirect={() => onUpdate({ preferDirectEmployers: !filters.preferDirectEmployers })} />
      <Text style={styles.label}>Deal breakers and preferences</Text>
      <HardChips present={present} filters={filters} onToggle={(field) => onUpdate(hardTogglePatch(filters, field))} />
      <Text style={styles.label}>Sources (confirm only the ones you checked)</Text>
      <SourceGroups sources={sources} onToggle={onToggleSource} />
      <Button title={busy ? 'Searching' : 'Run this search'} onPress={onRun} disabled={busy} testID="job-search-run" />
    </View>
  );
};

const RunInfo: React.FC<{ run: SavedSearchRun; onOpen: (url: string) => void; onCopy: (url: string) => void }> = ({ run, onOpen, onCopy }) => {
  const styles = useThemedStyles(createAssistantStyles);
  const mode = run.liveExecution === 'live' ? 'live run' : 'local or unverified run';
  return (
    <View style={styles.divider} testID="job-search-run-info">
      <Text style={styles.hint}>Provider used: {run.providerUsed.label} ({run.providerUsed.mode}) · {run.status} · {mode} · {new Date(run.ranAt).toISOString()}</Text>
      {run.notes.map((note, index) => <Text key={index} style={styles.hint}>{note}</Text>)}
      {run.browserLinks.slice(0, 6).map((link, index) => (
        <View key={link.query.id} style={styles.row}>
          <Button title={`Open Google link ${index + 1}`} variant="outline" size="small" onPress={() => onOpen(link.url)} testID={`job-search-browser-${index}`} />
          <Button title="Copy link" variant="ghost" size="small" onPress={() => onCopy(link.url)} testID={`job-search-copy-${index}`} />
        </View>
      ))}
    </View>
  );
};

const ResultsView: React.FC<{
  result: SearchResultRecord;
  savedIds: Set<string>;
  onSave: (opening: VerifiedOpening) => void;
  onOpen: (url: string) => void;
}> = ({ result, savedIds, onSave, onOpen }) => {
  const styles = useThemedStyles(createAssistantStyles);
  const skipped = result.verified.skipped.length;
  return (
    <View style={styles.divider} testID="job-search-results">
      <Text style={styles.label}>Ranked leads</Text>
      {result.verified.fuzzy.map((item) => <Text key={item.id} style={styles.error}>{item.reason}</Text>)}
      {result.ranked.length ? null : <Text style={styles.hint} testID="job-search-no-leads">No leads passed. Open the browser links or confirm more sources, then run the search again.</Text>}
      {result.ranked.map((opening) => (
        <OpeningCard key={opening.id} opening={opening} saved={savedIds.has(opening.id)} onSave={onSave} onOpen={onOpen} />
      ))}
      {result.failed.map(({ opening, failures }) => (
        <OpeningCard key={`failed-${opening.id}`} opening={opening} saved={savedIds.has(opening.id)} onSave={onSave} onOpen={onOpen} failed={failures} />
      ))}
      {skipped ? <Text style={styles.hint} testID="job-search-skipped">{skipped} closed, withdrawn or previously submitted posting{skipped === 1 ? '' : 's'} skipped. Reopen one for review only if it was reposted.</Text> : null}
    </View>
  );
};

function jobFromOpening(opening: VerifiedOpening): Job {
  const record = openingToJobRecord(opening, Date.now());
  return {
    id: record.id, company: record.company, title: record.title, posting: record.posting, link: record.link,
    stage: 'saved', notes: '', createdAt: record.createdAt, updatedAt: record.updatedAt,
    requisitionId: record.requisitionId, applicationUrl: record.applicationUrl, status: record.status,
    channel: record.channel, location: record.location, pay: record.pay, payUnknown: record.payUnknown,
    locationRestrictionUnknown: record.locationRestrictionUnknown, sources: record.sources,
    dateChecked: record.dateChecked, datePosted: record.datePosted,
  };
}

export const JobSearchAssistant: React.FC = () => {
  const styles = useThemedStyles(createAssistantStyles);
  const searches = useJobAssistant((s) => s.searches);
  const catalog = useJobAssistant((s) => s.catalog);
  const runs = useJobAssistant((s) => s.runs);
  const results = useJobAssistant((s) => s.results);
  const jobs = useJobs((s) => s.jobs);
  const [request, setRequest] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const active = searches.find((item) => item.id === selectedId) ?? searches[0];
  const result = active ? results[active.id] : undefined;
  const run = active ? runs[active.id] : undefined;
  const summary = active ? describeSavedSearch(active) : null;
  const knownSources = catalog.length ? catalog : defaultSourceCatalog();
  const savedIds = new Set(jobs.map((job) => job.id));

  const update = (patch: Partial<SavedSearchFilters>) => {
    if (active) useJobAssistant.getState().saveSearch(editSavedSearch(active, patch, Date.now()));
  };
  const parseAndSave = () => {
    if (!request.trim()) { setError('Describe the roles you want, or use the example.'); return; }
    const filters = parseSearchRequest(request, { now: Date.now() });
    useJobAssistant.getState().saveSearch(filters);
    setSelectedId(filters.id); setRequest(''); setError(null);
    setMessage(`Saved search: ${filters.name}. Check the filters and confirmed sources, then run it.`);
  };
  const loadExample = () => {
    const filters = makeExampleSearch(Date.now());
    useJobAssistant.getState().saveSearch(filters);
    setSelectedId(filters.id); setRequest(''); setError(null);
    setMessage(`Saved search: ${filters.name}. Edit any field, confirm sources, then run it.`);
  };
  const openLink = async (url: string) => {
    const deps = getJobAssistantDeps();
    const outcome = await (deps.openExternal ?? openExternalUrl)(url);
    if (!outcome.ok) { setError(outcome.error ?? 'Could not open the link.'); setMessage(`Copy this link into your browser: ${url}`); }
  };
  const runSearch = async () => {
    if (!active || busy) return;
    const invalid = validateSavedSearch(active);
    if (invalid.length) { setError(invalid.join(' ')); return; }
    setBusy(true); setError(null); setMessage(null);
    try {
      const deps = getJobAssistantDeps();
      const now = deps.now ?? (() => Date.now());
      const searchRun = await runSavedSearch(active, { configured: deps.search, sources: catalog, now, live: deps.live });
      const state = useJobAssistant.getState();
      state.setRun(searchRun);
      const history = state.submissions
        .filter((record) => record.submittedAt !== undefined || record.confirmationRef !== undefined)
        .map((record) => ({
          employer: record.employer, requisitionId: record.requisitionId, applicationUrl: record.snapshot?.applicationUrl,
          submittedAt: record.submittedAt ?? record.updatedAt, confirmation: record.confirmationRef,
          versions: record.versions as unknown as Record<string, unknown>,
        }));
      const verified = await verifyLeads(candidatesFromSearchRun(searchRun, catalog), { checkPosting: deps.checkPosting, submissions: history, catalog, now });
      const resumeState = useResumeFiles.getState();
      const chosen = resumeState.files.find((file) => file.id === resumeState.inUseId) ?? resumeState.files[0];
      const about = useAboutMe.getState().about;
      const profile = buildCandidateProfile({ filters: active, experiences: state.experiences, resumeText: chosen?.text ?? '', profileText: [about.work, about.notes, about.interests].filter(Boolean).join('\n') });
      const ranked = rankOpenings(verified.openings, profile);
      const { passed, failed } = applyDealBreakers(ranked, active, now());
      state.setResult(active.id, { run: searchRun, verified, ranked: passed, failed, savedAt: now() });
      setMessage(`${searchRun.providerUsed.label} · ${searchRun.queries.length} queries · ${verified.openings.length} lead${verified.openings.length === 1 ? '' : 's'} (${verified.merges.length} duplicate${verified.merges.length === 1 ? '' : 's'} merged).`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The search did not run.');
    } finally {
      setBusy(false);
    }
  };
  const saveLead = (opening: VerifiedOpening) => {
    if (savedIds.has(opening.id)) { setMessage('This job is already saved.'); return; }
    const job = jobFromOpening(opening);
    if (!useJobs.getState().add(job)) { setError('The job list is full. Remove some jobs first.'); return; }
    const packet = prepareApplicationPacketForJob(job);
    setError(null);
    setMessage(`Saved ${opening.title} at ${opening.employer}. ${packet.questions.length ? `${packet.questions.length} application question${packet.questions.length === 1 ? '' : 's'} saved together with the link.` : 'The posting link and application packet are saved.'} Open it under My jobs to fill and track it.`);
  };

  return (
    <View style={styles.card} testID="job-search-assistant">
      <Text style={styles.title}>Job search assistant</Text>
      <Text style={styles.hint}>Describe the roles you want. Atlantis builds separate queries and records the search provider and time. A search result is a lead only: check the employer or portal page before you apply. Résumé scoring stays separate; nothing uploads your résumé without your consent.</Text>
      <TextInput value={request} onChangeText={setRequest} multiline style={[styles.input, styles.multi]}
        placeholder="For example: remote accounting roles in Colorado at smaller employers" accessibilityLabel="Job search request" testID="job-search-request" />
      <View style={styles.row}>
        <Button title="Save search" onPress={parseAndSave} disabled={busy} testID="job-search-parse" />
        <Button title="Use an example" variant="outline" onPress={loadExample} disabled={busy} testID="job-search-example" />
      </View>
      {searches.map((item) => (
        <TouchableOpacity key={item.id} onPress={() => { setSelectedId(item.id); setMessage(null); setError(null); }}
          accessibilityRole="button" style={[styles.chip, active?.id === item.id && styles.chipOn]} testID={`job-search-pick-${item.id}`}>
          <Text style={active?.id === item.id ? styles.chipTextOn : styles.chipText}>{item.name}</Text>
        </TouchableOpacity>
      ))}
      {error ? <Text style={styles.error} testID="job-search-error">{error}</Text> : null}
      {message ? <Text style={styles.ok} testID="job-search-message">{message}</Text> : null}
      {active && summary ? (
        <SearchEditor filters={active} summary={summary} sources={knownSources} present={presentFilterFields(active)} busy={busy}
          onUpdate={update} onToggleSource={(id) => useJobAssistant.getState().toggleSource(id)} onRun={() => { void runSearch(); }} />
      ) : null}
      {run ? <RunInfo run={run} onOpen={(url) => { void openLink(url); }} onCopy={(url) => { Clipboard.setString(url); setMessage('Search link copied.'); }} /> : null}
      {result ? <ResultsView result={result} savedIds={savedIds} onSave={saveLead} onOpen={(url) => { void openLink(url); }} /> : null}
    </View>
  );
};

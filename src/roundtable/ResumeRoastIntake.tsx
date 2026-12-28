/**
 * Resume Roast intake: choose a saved resume/CV and optional cover letter, add the target posting and employer link,
 * role level, location and pay constraints, allow the About me profile, and add dated labor-market evidence.
 * Shows the local ATS checklist and evidence-based strengths/gaps before the roast starts.
 */
import React, { useState } from 'react';
import { Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useNavigation } from '@react-navigation/native';
import { useTheme, useThemedStyles } from '../theme';
import { SIZES } from '../design/tokens';
import { Button } from '../components/Button';
import { pick as pickDocument, keepLocalCopy, types, isErrorWithCode, errorCodes } from '@react-native-documents/picker';
import { documentService } from '../services/documentService';
import { addResumeAndReview } from '../resume/resumeReview';
import { useResumeFiles, kindFromName } from '../resume/resumeStore';
import { useJobs } from '../jobs/jobStore';
import { useAboutMe } from '../stores/aboutMeStore';
import {
  CREDIBILITY_LABELS, ROLE_LEVELS, analyzeAtsResume, resumeEvidence, validateLaborMarketEvidence,
  type LaborMarketEvidence, type ResumeRoastIntake, type SourceCredibility,
} from './resumeRoast';
import { lookupLaborMarketSources } from './laborMarketLookup';
import { createResumeRoastStyles } from './ResumeRoastIntake.styles';

interface Props { value: ResumeRoastIntake; onChange: (next: ResumeRoastIntake) => void; now?: number }
type RoastStyles = ReturnType<typeof createResumeRoastStyles>;

const slug = (value: string): string => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const EMPTY_DRAFT: LaborMarketEvidence = { source: '', url: '', date: '', credibility: 'unknown', note: '' };

/** Controlled chip used for resume choice, role level and source credibility. */
const Choice: React.FC<{ label: string; selected: boolean; onPress: () => void; testID: string; styles: RoastStyles }> = ({ label, selected, onPress, testID, styles }) => (
  <TouchableOpacity onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected }} testID={testID} style={[styles.chip, selected && styles.chipOn]}>
    {selected ? <Icon name="check" size={SIZES.icon.sm} color={styles.chipTextOn.color} /> : null}
    <Text style={selected ? styles.chipTextOn : styles.chipText} numberOfLines={1}>{label}</Text>
  </TouchableOpacity>
);

/** Shows that the chosen resume is only for this roast, with an explicit action to make it the default. */
const DefaultResumeControl: React.FC<{ selected: { id: string; name: string; kind: 'resume' | 'cv' } | null; inUseId: string | null; onMakeDefault: (id: string) => void; styles: RoastStyles }> = ({ selected, inUseId, onMakeDefault, styles }) => {
  if (!selected) return null;
  const isDefault = inUseId === selected.id;
  return (
    <>
      <Text style={styles.hint} testID="resume-roast-resume-note">Choosing a resume here only changes this roast. Your default resume for new applications stays the same unless you make this the default.</Text>
      <Button
        title={isDefault ? 'Default resume for new applications' : 'Make this my default resume'}
        variant="outline"
        disabled={isDefault}
        onPress={() => onMakeDefault(selected.id)}
        testID="resume-roast-make-default"
      />
    </>
  );
};

/** One line of the ATS checklist with a plain pass or check mark label. */
const CheckLine: React.FC<{ ok: boolean; detail: string; testID: string; styles: RoastStyles }> = ({ ok, detail, testID, styles }) => (
  <Text testID={testID} style={[styles.check, ok ? styles.pass : styles.fail]}>{`${ok ? 'Pass' : 'Check'}: ${detail}`}</Text>
);

interface LiveLookupProps { value: ResumeRoastIntake; onAdd: (entries: LaborMarketEvidence[]) => void; now?: number; styles: RoastStyles }

/** Opt-in live lookup section: off by default and sends nothing until the switch is on and the button is pressed. */
const LiveLaborMarketLookup: React.FC<LiveLookupProps> = ({ value, onAdd, now, styles }) => {
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failures, setFailures] = useState<string[]>([]);
  const run = async () => {
    if (!consent || busy) return;
    setBusy(true); setMessage(''); setFailures([]);
    try {
      const result = await lookupLaborMarketSources({
        posting: value.posting, location: value.location, roleLevel: value.roleLevel, industry: value.industry,
        employerUrl: value.employerUrl, consent, now,
      });
      const keyOf = (entry: LaborMarketEvidence): string => `${entry.url}|${entry.date}|${entry.source}`;
      const known = new Set(value.laborMarket.map(keyOf));
      const fresh = result.evidence.filter((entry) => !known.has(keyOf(entry)));
      if (fresh.length) onAdd(fresh);
      const noun = fresh.length === 1 ? 'source' : 'sources';
      setMessage(fresh.length ? `Found ${fresh.length} dated ${noun}. Checked ${result.checkedAt}.` : `No new dated sources found. Checked ${result.checkedAt}.`);
      setFailures(result.failures);
    } catch {
      setFailures(['Live lookup could not run. Check your connection and try again.']);
    } finally { setBusy(false); }
  };
  return (
    <>
      <View style={styles.row}>
        <View style={styles.grow}>
          <Text style={styles.text}>Find live official and employer sources</Text>
          <Text style={styles.hint}>Off by default. When on, the lookup sends the role, location, seniority and industry to the web search provider and reads official or employer pages. Only pages with a real date are added.</Text>
        </View>
        <Switch value={consent} onValueChange={(next) => { setConsent(next); setMessage(''); setFailures([]); }}
          accessibilityLabel="Find live official and employer sources" testID="resume-roast-live-consent" />
      </View>
      <Button title="Find live sources" variant="outline" disabled={!consent || busy || value.posting.trim().length < 10} loading={busy}
        onPress={run} testID="resume-roast-live-search" />
      {!!message && <Text style={styles.hint} testID="resume-roast-live-status">{message}</Text>}
      {failures.length > 0 && <Text style={styles.error} testID="resume-roast-live-failures">{failures.join(' ')}</Text>}
    </>
  );
};

/** The intake fields for the Resume Roast format. All data stays local and is placed in the session notes. */
export const ResumeRoastIntakePanel: React.FC<Props> = ({ value, onChange, now }) => {
  const styles = useThemedStyles(createResumeRoastStyles);
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const files = useResumeFiles((s) => s.files);
  const setInUse = useResumeFiles((s) => s.setInUse);
  const inUseId = useResumeFiles((s) => s.inUseId);
  const jobs = useJobs((s) => s.jobs);
  const about = useAboutMe((s) => s.about);
  const [draft, setDraft] = useState<LaborMarketEvidence>(EMPTY_DRAFT);
  const [evidenceError, setEvidenceError] = useState('');
  const [attachBusy, setAttachBusy] = useState(false);
  const [attachError, setAttachError] = useState('');
  const selected = files.find((file) => file.id === value.resumeId) ?? null;
  const coverJobs = jobs.filter((job) => !!job.coverLetter?.trim());
  const ats = selected && value.posting.trim() ? analyzeAtsResume(selected.text, value.posting) : null;
  const evidence = ats && selected ? resumeEvidence(selected.text, value.posting, ats) : null;
  const profileBits = [about.name, about.work, about.interests, about.notes].filter((part) => part?.trim());
  const set = (patch: Partial<ResumeRoastIntake>) => onChange({ ...value, ...patch });

  const addEvidence = () => {
    const errors = validateLaborMarketEvidence(draft, now);
    if (errors.length) { setEvidenceError(errors.join(' ')); return; }
    const entry: LaborMarketEvidence = { ...draft, source: draft.source.trim(), url: draft.url.trim(), date: draft.date.trim(), note: draft.note.trim() };
    set({ laborMarket: [...value.laborMarket, entry] });
    setDraft(EMPTY_DRAFT);
    setEvidenceError('');
  };
  const removeEvidence = (index: number) => set({ laborMarket: value.laborMarket.filter((_, i) => i !== index) });
  const openResumeTools = () => navigation.navigate('ResumeTools');

  /** Attach a resume, CV or cover letter from this screen and select it for the roast right away. */
  const attachResume = async () => {
    setAttachError('');
    try {
      const [picked] = await pickDocument({ type: [types.pdf, types.docx, types.plainText], mode: 'import', allowMultiSelection: false });
      setAttachBusy(true);
      const [copy] = await keepLocalCopy({ files: [{ uri: picked.uri, fileName: picked.name ?? 'resume' }], destination: 'documentDirectory' });
      const path = copy.status === 'success' ? copy.localUri : picked.uri;
      const doc = await documentService.processDocumentFromPath(path, picked.name ?? 'resume');
      if (!doc?.textContent?.trim()) {
        setAttachError('Atlantis could not read any words in that file. If it is a scan, open it in a chat first so the vision model can read it, then paste the text as notes.');
        return;
      }
      const name = picked.name ?? doc.fileName ?? 'resume';
      const id = addResumeAndReview({ kind: kindFromName(name), name, uri: doc.uri ?? path, text: doc.textContent });
      const added = useResumeFiles.getState().files.find((f) => f.id === id);
      if (added) set({ resumeId: added.id });
    } catch (e) {
      if (!(isErrorWithCode(e) && e.code === errorCodes.OPERATION_CANCELED)) setAttachError('That file could not be added. Pick a PDF, Word or text file and try again.');
    } finally { setAttachBusy(false); }
  };

  return (
    <View style={styles.box} testID="resume-roast-intake">
      <Text style={styles.title}>Resume roast intake</Text>
      <Text style={styles.hint}>Everything here stays on the phone and is placed in the session notes. Strength and gap notes use only the words in your resume and the posting.</Text>

      <Text style={styles.label}>RESUME, CV OR COVER LETTER</Text>
      <Text style={styles.hint}>Attach a PDF, Word or text file here. It stays on this phone and is saved in Resume tools for other tools.</Text>
      <Button title={attachBusy ? 'Reading the file' : 'Attach a resume, CV or cover letter'} variant="outline" disabled={attachBusy} onPress={attachResume} testID="resume-roast-attach" />
      {!!attachError && <Text style={styles.error} testID="resume-roast-attach-error">{attachError}</Text>}
      <Text style={styles.label}>RESUME OR CV FROM RESUME TOOLS</Text>
      {files.length ? (
        <View style={styles.chips}>
          {files.map((file) => (
            <Choice key={file.id} label={`${file.kind === 'cv' ? 'CV' : 'Resume'}: ${file.name}`} selected={file.id === value.resumeId}
              onPress={() => set({ resumeId: file.id })} testID={`resume-roast-resume-${file.id}`} styles={styles} />
          ))}
        </View>
      ) : (
        <View style={styles.gap}>
          <Text style={styles.hint} testID="resume-roast-no-resume">No resume or CV is saved in Resume tools yet.</Text>
          <Button title="Open Resume tools" variant="outline" onPress={openResumeTools} testID="resume-roast-open-resume-tools" />
        </View>
      )}

      <DefaultResumeControl selected={selected} inUseId={inUseId} onMakeDefault={setInUse} styles={styles} />

      {coverJobs.length ? (
        <>
          <Text style={styles.label}>COVER LETTER FROM JOBS (OPTIONAL)</Text>
          <View style={styles.chips}>
            <Choice label="None" selected={!value.coverLetterJobId} onPress={() => set({ coverLetterJobId: '' })} testID="resume-roast-cover-none" styles={styles} />
            {coverJobs.map((job) => (
              <Choice key={job.id} label={`${job.title} at ${job.company}`} selected={value.coverLetterJobId === job.id}
                onPress={() => set({ coverLetterJobId: job.id })} testID={`resume-roast-cover-${job.id}`} styles={styles} />
            ))}
          </View>
        </>
      ) : null}

      <Text style={styles.label}>TARGET JOB POSTING</Text>
      <TextInput value={value.posting} onChangeText={(posting) => set({ posting })} multiline placeholder="Paste the job posting here"
        placeholderTextColor={colors.textMuted} style={[styles.input, styles.multi]} testID="resume-roast-posting" />
      <Text style={styles.label}>EMPLOYER OR POSTING LINK (OPTIONAL)</Text>
      <TextInput value={value.employerUrl} onChangeText={(employerUrl) => set({ employerUrl })} placeholder="https://employer.example/jobs/123"
        placeholderTextColor={colors.textMuted} autoCapitalize="none" autoCorrect={false} style={styles.input} testID="resume-roast-employer-url" />
      <Text style={styles.label}>ROLE LEVEL</Text>
      <View style={styles.chips}>
        {ROLE_LEVELS.map((level) => (
          <Choice key={level} label={level} selected={value.roleLevel === level} onPress={() => set({ roleLevel: value.roleLevel === level ? '' : level })}
            testID={`resume-roast-level-${slug(level)}`} styles={styles} />
        ))}
      </View>
      <Text style={styles.label}>LOCATION CONSTRAINT (OPTIONAL)</Text>
      <TextInput value={value.location} onChangeText={(location) => set({ location })} placeholder="City, remote, or relocation area"
        placeholderTextColor={colors.textMuted} style={styles.input} testID="resume-roast-location" />
      <Text style={styles.label}>INDUSTRY (OPTIONAL)</Text>
      <TextInput value={value.industry} onChangeText={(industry) => set({ industry })} placeholder="e.g. Healthcare, retail, software"
        placeholderTextColor={colors.textMuted} style={styles.input} testID="resume-roast-industry" />
      <Text style={styles.label}>PAY CONSTRAINT (OPTIONAL)</Text>
      <TextInput value={value.pay} onChangeText={(pay) => set({ pay })} placeholder="e.g. at least 62,000 or 28 per hour"
        placeholderTextColor={colors.textMuted} style={styles.input} testID="resume-roast-pay" />

      <View style={styles.row}>
        <View style={styles.grow}>
          <Text style={styles.text}>Use my About me profile for this roast</Text>
          <Text style={styles.hint}>Only this local session sees it, and only when switched on.</Text>
        </View>
        <Switch value={value.useProfile} onValueChange={(useProfile) => set({ useProfile })} accessibilityLabel="Use my About me profile for this roast" testID="resume-roast-use-profile" />
      </View>
      {value.useProfile ? (
        <Text style={styles.hint} testID="resume-roast-profile-preview">{profileBits.length ? `Shared: ${profileBits.join(' · ').slice(0, 400)}` : 'About me is empty. The roast will not invent a profile.'}</Text>
      ) : null}

      {ats && evidence ? (
        <View testID="resume-roast-ats">
          <Text style={styles.label}>ATS CHECK (CHECKLIST, NOT A SCORE PREDICTION)</Text>
          <Text style={styles.text} testID="resume-roast-ats-summary">{`${ats.passed} of ${ats.total} checks passed.`}</Text>
          {ats.checks.map((check) => <CheckLine key={check.id} ok={check.ok} detail={check.detail} testID={`resume-roast-ats-${check.id}`} styles={styles} />)}
          <Text style={styles.label}>STRENGTHS FROM THIS RESUME</Text>
          <Text style={styles.text} testID="resume-roast-strengths">{evidence.strengths.length ? evidence.strengths.join('\n') : 'None found from the resume text. Do not invent any.'}</Text>
          <Text style={styles.label}>GAPS FROM THIS RESUME AND POSTING</Text>
          <Text style={styles.text} testID="resume-roast-gaps">{evidence.gaps.length ? evidence.gaps.join('\n') : 'None found by these checks.'}</Text>
        </View>
      ) : null}

      <Text style={styles.label}>LABOR-MARKET EVIDENCE (OPTIONAL, DATED)</Text>
      <Text style={styles.hint}>Only dated sources added here or found by the live lookup may be cited. Add holiday or seasonal claims only with real evidence; never claim holiday hiring is zero.</Text>
      <LiveLaborMarketLookup value={value} onAdd={(entries) => set({ laborMarket: [...value.laborMarket, ...entries] })} now={now} styles={styles} />
      {value.laborMarket.map((entry, index) => (
        <View key={`${entry.source}-${index}`} style={styles.evidenceRow} testID={`resume-roast-evidence-item-${index}`}>
          <Text style={[styles.text, styles.grow]}>{`${entry.source} — ${entry.date} — ${CREDIBILITY_LABELS[entry.credibility]}`}</Text>
          <TouchableOpacity onPress={() => removeEvidence(index)} accessibilityRole="button" accessibilityLabel={`Remove labor-market evidence ${entry.source}`} style={styles.remove} testID={`resume-roast-evidence-remove-${index}`}>
            <Icon name="trash-2" size={SIZES.icon.sm} color={colors.error} />
          </TouchableOpacity>
        </View>
      ))}
      <TextInput value={draft.source} onChangeText={(source) => setDraft((d) => ({ ...d, source }))} placeholder="Source name (e.g. Bureau of Labor Statistics)" placeholderTextColor={colors.textMuted} style={styles.input} testID="resume-roast-evidence-source" />
      <TextInput value={draft.url} onChangeText={(url) => setDraft((d) => ({ ...d, url }))} placeholder="Source link (optional)" placeholderTextColor={colors.textMuted} autoCapitalize="none" autoCorrect={false} style={styles.input} testID="resume-roast-evidence-url" />
      <TextInput value={draft.date} onChangeText={(date) => setDraft((d) => ({ ...d, date }))} placeholder="Source date (YYYY-MM-DD)" placeholderTextColor={colors.textMuted} autoCapitalize="none" style={styles.input} testID="resume-roast-evidence-date" />
      <View style={styles.chips}>
        {(Object.keys(CREDIBILITY_LABELS) as SourceCredibility[]).map((key) => (
          <Choice key={key} label={CREDIBILITY_LABELS[key]} selected={draft.credibility === key} onPress={() => setDraft((d) => ({ ...d, credibility: key }))}
            testID={`resume-roast-cred-${key}`} styles={styles} />
        ))}
      </View>
      <TextInput value={draft.note} onChangeText={(note) => setDraft((d) => ({ ...d, note }))} placeholder="What the source says (optional)" placeholderTextColor={colors.textMuted} style={styles.input} testID="resume-roast-evidence-note" />
      {!!evidenceError && <Text style={styles.error} testID="resume-roast-evidence-error">{evidenceError}</Text>}
      <Button title="Add evidence" variant="outline" onPress={addEvidence} testID="resume-roast-evidence-add" />
      {!selected && files.length > 0 ? <Text style={styles.hint} testID="resume-roast-need-resume">Choose a resume or CV above to run the roast.</Text> : null}
    </View>
  );
};

/**
 * Employer research with sources for one saved job. Uses the configured search and page reader when ready;
 * shows verified facts, three job priorities, sources and unknowns. Private resume text is never sent.
 */
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Button } from '../components/Button';
import { useThemedStyles } from '../theme/useThemedStyles';
import { useResumeFiles } from '../resume/resumeStore';
import { useJobAssistant } from './assistant/assistantStore';
import { getJobAssistantDeps } from './jobAssistantRuntime';
import { createAssistantStyles } from './assistantUi';
import { researchEmployer, briefMarkdown } from './assistant/research';
import { defaultSourceCatalog, sourceForUrl } from './assistant/sources';
import { isShareableExperience } from './assistant/experiences';
import type { Job } from './jobs';

const postingResponsibilities = (posting: string): string[] =>
  posting.split(/\r?\n/).map((line) => line.replace(/^[-*•·\d.)]+\s*/, '').trim())
    .filter((line) => line.length >= 12 && line.length <= 220).slice(0, 6);

export const JobResearchCard: React.FC<{ job: Job }> = ({ job }) => {
  const styles = useThemedStyles(createAssistantStyles);
  const brief = useJobAssistant((s) => s.briefs[job.id]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const research = async () => {
    if (busy) return;
    setBusy(true); setError(null); setMessage(null);
    try {
      const deps = getJobAssistantDeps();
      const experiences = useJobAssistant.getState().experiences.filter((entry) => isShareableExperience(entry));
      const resumeFiles = useResumeFiles.getState().files;
      const inUseId = useResumeFiles.getState().inUseId;
      const resumeText = (resumeFiles.find((file) => file.id === inUseId) ?? resumeFiles[0])?.text ?? '';
      const link = job.applicationUrl ?? job.link;
      let officialDomain: string | undefined;
      if (link) {
        try {
          const host = new URL(link).hostname.replace(/^www\./, '');
          // Only an employer's own site is an official domain; a board or ATS host is not.
          if (!sourceForUrl(link, defaultSourceCatalog())) officialDomain = host;
        } catch { /* keep unresolved */ }
      }
      const candidateExperiences = experiences
        .map((entry) => [entry.situation, entry.personalActions[0], entry.result].filter(Boolean).join(' ').slice(0, 400))
        .filter(Boolean).slice(0, 6);
      if (!deps.search) {
        setMessage('No search provider is configured. The brief uses only the verified posting details and lists what is unknown.');
      }
      const next = await researchEmployer({
        employer: job.company, title: job.title,
        ...(job.location ? { location: job.location } : {}),
        postingText: job.posting,
        ...(link ? { postingUrl: link } : {}),
        ...(officialDomain ? { officialDomain } : {}),
        responsibilities: postingResponsibilities(job.posting),
        candidateExperiences,
        privateTexts: [resumeText, ...experiences.map((entry) => entry.situation)].filter((text) => text.trim().length > 12),
      }, {
        search: deps.search ? (query: string) => deps.search!.search(query) : async () => { throw new Error('No search provider is configured.'); },
        fetchPage: deps.fetchPage ?? (async (url: string) => { throw new Error(`The page reader is not ready for ${url}.`); }),
        now: deps.now,
        live: deps.live,
      });
      useJobAssistant.getState().setBrief(job.id, next);
      setMessage(next.identity.verified
        ? 'Employer brief updated with verified sources and three priorities.'
        : 'The employer identity could not be verified. The brief uses only the verified posting details and lists what is unknown.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The employer research did not run.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.card} testID="job-research-card">
      <Text style={styles.title}>Employer research before writing</Text>
      <Text style={styles.hint}>Finds the official site, careers page, services, values, recent news and industry challenges. Every fact records its link, date and passage, and is labelled as an employer claim, third-party report or inference. Your private stories and resume text never go into a search query.</Text>
      <Button title={busy ? 'Researching' : 'Research with sources'} onPress={() => { void research(); }} disabled={busy || !job.company.trim()} testID="job-research-sources" />
      {error ? <Text style={styles.error} testID="job-research-error">{error}</Text> : null}
      {message ? <Text style={styles.ok} testID="job-research-message">{message}</Text> : null}
      {brief ? <Text style={styles.bodySecondary} selectable testID="job-research-brief">{briefMarkdown(brief)}</Text> : null}
    </View>
  );
};

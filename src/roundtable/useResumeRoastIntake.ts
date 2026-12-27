/** Resume Roast intake state: restores the saved draft, applies a seed from a job, keeps a valid resume selected, and clears on start. */
import { useEffect, useRef, useState } from 'react';
import { useResumeFiles } from '../resume/resumeStore';
import type { ResumeRoastIntake } from './resumeRoast';
import { clearResumeRoastDraft, loadResumeRoastDraft, mergeResumeRoastSeed, saveResumeRoastDraft } from './resumeRoastDraft';

export function useResumeRoastIntake(isRoast: boolean, seed?: Partial<ResumeRoastIntake>) {
  const [intake, setIntake] = useState<ResumeRoastIntake>(() => mergeResumeRoastSeed(null, seed));
  const draftReady = useRef(false);
  const resumeFiles = useResumeFiles((s) => s.files);
  const resumeInUseId = useResumeFiles((s) => s.inUseId);

  useEffect(() => {
    if (!isRoast) { draftReady.current = false; return undefined; }
    let alive = true;
    draftReady.current = false;
    loadResumeRoastDraft().then((saved) => {
      if (!alive) return;
      draftReady.current = true;
      if (saved || seed) setIntake((prev) => mergeResumeRoastSeed(saved ?? prev, seed));
    }).catch(() => {
      if (!alive) return;
      draftReady.current = true;
      if (seed) setIntake((prev) => mergeResumeRoastSeed(prev, seed));
    });
    return () => { alive = false; };
  }, [isRoast, seed]);

  useEffect(() => {
    if (!isRoast || !draftReady.current) return;
    void saveResumeRoastDraft(intake).catch(() => undefined);
  }, [isRoast, intake]);

  useEffect(() => {
    if (!isRoast) return;
    const chosen = !!intake.resumeId && resumeFiles.some((f) => f.id === intake.resumeId);
    if (chosen) return;
    const pick = resumeFiles.find((f) => f.id === resumeInUseId) ?? resumeFiles[0];
    const nextId = pick?.id ?? '';
    if ((intake.resumeId || '') === nextId) return;
    setIntake((prev) => ((prev.resumeId || '') === nextId ? prev : { ...prev, resumeId: nextId }));
  }, [isRoast, intake.resumeId, resumeFiles, resumeInUseId]);

  const clearDraft = () => {
    draftReady.current = false;
    void clearResumeRoastDraft().catch(() => undefined);
  };

  return { intake, setIntake, resumeFiles, clearDraft };
}

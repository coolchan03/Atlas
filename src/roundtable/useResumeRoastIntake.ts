/** Resume Roast intake state: restores the saved draft, applies a seed from a job, keeps a valid resume selected, and clears on start. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useResumeFiles } from '../resume/resumeStore';
import type { ResumeRoastIntake } from './resumeRoast';
import { clearResumeRoastDraft, loadResumeRoastDraft, mergeResumeRoastSeed, parseResumeRoastDraft, saveResumeRoastDraft } from './resumeRoastDraft';

const INTAKE_KEYS = ['resumeId', 'coverLetterJobId', 'posting', 'employerUrl', 'roleLevel', 'location', 'industry', 'pay', 'useProfile', 'laborMarket'] as const;
type IntakeKey = (typeof INTAKE_KEYS)[number];
export type ResumeRoastTouched = Partial<Record<IntakeKey, boolean>>;

const TEXT_KEYS = ['resumeId', 'coverLetterJobId', 'posting', 'employerUrl', 'roleLevel', 'location', 'industry', 'pay'] as const;
const sameValue = (a: unknown, b: unknown): boolean => (Array.isArray(a) && Array.isArray(b) ? JSON.stringify(a) === JSON.stringify(b) : a === b);
const sameIntake = (a: ResumeRoastIntake, b: ResumeRoastIntake): boolean => INTAKE_KEYS.every((key) => sameValue(a[key], b[key]));

/**
 * Merges a saved draft (and an optional job seed) into the intake without overwriting fields the person already
 * changed since the form opened. Pure.
 */
export function mergeLateResumeRoastDraft(
  current: ResumeRoastIntake,
  input: { saved: ResumeRoastIntake | null; touched: ResumeRoastTouched; seed?: Partial<ResumeRoastIntake> | null },
): ResumeRoastIntake {
  const { saved, touched, seed } = input;
  const next: ResumeRoastIntake = { ...current, laborMarket: [...current.laborMarket] };
  const apply = (source: Partial<ResumeRoastIntake> | null | undefined) => {
    if (!source || typeof source !== 'object') return;
    for (const key of TEXT_KEYS) {
      if (touched[key]) continue;
      const value = source[key];
      if (typeof value === 'string') next[key] = value;
    }
    if (!touched.useProfile && typeof source.useProfile === 'boolean') next.useProfile = source.useProfile;
    if (!touched.laborMarket && Array.isArray(source.laborMarket)) {
      const parsed = parseResumeRoastDraft({ laborMarket: source.laborMarket });
      if (parsed) next.laborMarket = parsed.laborMarket;
    }
  };
  apply(saved);
  apply(seed);
  return next;
}

export function useResumeRoastIntake(isRoast: boolean, seed?: Partial<ResumeRoastIntake>) {
  const [intake, setIntakeState] = useState<ResumeRoastIntake>(() => mergeResumeRoastSeed(null, seed));
  const intakeRef = useRef(intake);
  const touchedRef = useRef<ResumeRoastTouched>({});
  const draftReady = useRef(false);
  const seedRef = useRef(seed);
  seedRef.current = seed;
  const resumeFiles = useResumeFiles((s) => s.files);
  const resumeInUseId = useResumeFiles((s) => s.inUseId);

  /** An edit from the form: the changed fields become protected from a late saved draft. */
  const setIntake = useCallback((action: ResumeRoastIntake | ((prev: ResumeRoastIntake) => ResumeRoastIntake)) => {
    const prev = intakeRef.current;
    const next = typeof action === 'function' ? (action as (value: ResumeRoastIntake) => ResumeRoastIntake)(prev) : action;
    if (next === prev) return;
    for (const key of INTAKE_KEYS) if (!sameValue(next[key], prev[key])) touchedRef.current[key] = true;
    intakeRef.current = next;
    setIntakeState(next);
  }, []);

  /** An internal update (the default resume pick or the saved draft): it does not count as fresh typing. */
  const replaceIntake = useCallback((next: ResumeRoastIntake) => {
    intakeRef.current = next;
    setIntakeState(next);
  }, []);

  useEffect(() => {
    if (!isRoast) { draftReady.current = false; touchedRef.current = {}; return undefined; }
    let alive = true;
    draftReady.current = false;
    touchedRef.current = {};
    const applySaved = (saved: ResumeRoastIntake | null) => {
      if (!alive) return;
      draftReady.current = true;
      if (!saved && !seedRef.current) return;
      const next = mergeLateResumeRoastDraft(intakeRef.current, { saved, touched: touchedRef.current, seed: seedRef.current });
      if (!sameIntake(next, intakeRef.current)) replaceIntake(next);
    };
    loadResumeRoastDraft().then(applySaved).catch(() => applySaved(null));
    return () => { alive = false; };
  }, [isRoast, replaceIntake]);

  useEffect(() => {
    if (!isRoast || !draftReady.current) return;
    void saveResumeRoastDraft(intake).catch(() => undefined);
  }, [isRoast, intake]);

  useEffect(() => {
    if (!isRoast) return;
    const current = intakeRef.current;
    const chosen = !!current.resumeId && resumeFiles.some((f) => f.id === current.resumeId);
    if (chosen) return;
    const pick = resumeFiles.find((f) => f.id === resumeInUseId) ?? resumeFiles[0];
    const nextId = pick?.id ?? '';
    if ((current.resumeId || '') === nextId) return;
    replaceIntake({ ...current, resumeId: nextId });
  }, [isRoast, intake.resumeId, resumeFiles, resumeInUseId, replaceIntake]);

  const clearDraft = useCallback(() => {
    draftReady.current = false;
    touchedRef.current = {};
    void clearResumeRoastDraft().catch(() => undefined);
  }, []);

  return { intake, setIntake, resumeFiles, clearDraft };
}

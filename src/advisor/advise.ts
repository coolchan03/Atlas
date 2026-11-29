/**
 * Which of the models on the phone suits a job, and why. For each model the memory it would really need for the job (its weights, the
 * conversation memory for the length the job needs, and the picture file when pictures are wanted) is worked out with the same estimate the
 * app uses before it loads a model, and compared with the memory the phone can spare. Then the choice follows the job: the biggest model that
 * fits comfortably for quality jobs, a small fast one for quick answers. Every recommendation says its reason, and a model that will not fit says so.
 */
import { estimateTextLoad } from '../services/loadEstimate';

export type Job = 'chat' | 'quick' | 'writing' | 'long' | 'pictures';
export const JOBS: Array<{ id: Job; label: string; hint: string; contextLength: number }> = [
  { id: 'chat', label: 'Everyday chat', hint: 'Questions and conversation.', contextLength: 4096 },
  { id: 'quick', label: 'Quick answers', hint: 'Short replies, as fast as possible.', contextLength: 2048 },
  { id: 'writing', label: 'Writing and code', hint: 'Longer answers where quality matters.', contextLength: 8192 },
  { id: 'long', label: 'Long documents', hint: 'Reading and summarising big texts, which needs memory for a long conversation.', contextLength: 16384 },
  { id: 'pictures', label: 'Pictures', hint: 'Reading photos and screenshots (needs a model with a vision file).', contextLength: 4096 },
];

export interface ModelInfo { id: string; name: string; fileSize: number; engine?: string; mmProjSize?: number; hasVision: boolean }
export type Fit = 'comfortable' | 'tight' | 'too-big';
export interface Advice { model: ModelInfo; fit: Fit; needGB: number; reason: string; rank: number }

const COMFORT = 0.7; // up to this share of the spare memory is comfortable; the phone also needs room for the app and the system

export function fitOf(needGB: number, spareGB: number): Fit {
  return needGB <= spareGB * COMFORT ? 'comfortable' : needGB <= spareGB * 0.95 ? 'tight' : 'too-big';
}

/** Ranks the models for a job. The first entry is the recommendation; models that cannot do the job (no vision file for pictures) are left out and named in `skipped`. */
export function advise(o: { job: Job; models: ModelInfo[]; spareGB: number; overheadMultiplier?: number }): { advice: Advice[]; skipped: string[]; spareGB: number } {
  const job = JOBS.find((j) => j.id === o.job)!;
  const skipped: string[] = [];
  const rated: Advice[] = [];
  for (const m of o.models) {
    if (job.id === 'pictures' && !m.hasVision) { skipped.push(`${m.name} has no vision file`); continue; }
    const est = estimateTextLoad({ fileSizeBytes: m.fileSize, mmProjBytes: job.id === 'pictures' ? m.mmProjSize : 0, contextLength: job.contextLength, overheadMultiplier: o.overheadMultiplier ?? 1.2 });
    const fit = fitOf(est.totalGB, o.spareGB);
    const gb = Math.round(est.totalGB * 10) / 10;
    const reason = fit === 'comfortable' ? `Needs about ${gb} GB of the ${o.spareGB.toFixed(1)} GB you can spare.` : fit === 'tight' ? `Needs about ${gb} GB of the ${o.spareGB.toFixed(1)} GB you can spare: it may load but leave little room.` : `Needs about ${gb} GB but only ${o.spareGB.toFixed(1)} GB is spare for ${job.label.toLowerCase()}.`;
    rated.push({ model: m, fit, needGB: est.totalGB, reason, rank: 0 });
  }
  // A model that fits comfortably always ranks above one that is a tight fit, and that above one that will not fit. Within a group, quick answers
  // favour the smallest model and every other job the biggest (size is the best simple guide to quality).
  const tier = (a: Advice): number => (a.fit === 'comfortable' ? 2 : a.fit === 'tight' ? 1 : 0);
  rated.sort((x, y) => tier(y) - tier(x) || (job.id === 'quick' ? x.needGB - y.needGB : y.needGB - x.needGB) || x.model.name.localeCompare(y.model.name));
  rated.forEach((a, i) => { a.rank = i + 1; });
  return { advice: rated, skipped, spareGB: o.spareGB };
}

/** One sentence about whether a bigger model could be worth downloading. */
export function headroomNote(models: ModelInfo[], spareGB: number, job: Job): string {
  const biggest = Math.max(0, ...models.map((m) => m.fileSize)) / 1024 ** 3;
  const room = spareGB * COMFORT - ((JOBS.find((j) => j.id === job)!.contextLength * 0.0005) + 0.5); // rough room left for weights after conversation memory and overhead
  if (room > biggest * 1.5 && job !== 'quick') return `You have room for a model of up to about ${room.toFixed(1)} GB; the biggest you have is ${biggest.toFixed(1)} GB. A larger model would answer better.`;
  return '';
}

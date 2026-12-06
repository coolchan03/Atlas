import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Does speculative decoding (an MTP file, or MTP layers inside the model) actually make THIS model faster on THIS phone? Writing speed is
 * remembered separately for replies written with it and without it, so the answer comes from the phone's own replies, not from a claim.
 * The result is shown on the model card; nothing is switched off by it (the person chose to attach it).
 */
interface Side { decode: number; samples: number }
export interface SpecRecord { on: Side; off: Side; acceptance?:{drafted:number;accepted:number;replies:number}; /** When speculative decoding was left off because it was slower (ms since 1970). */ offSince?: number }

interface SpecState {
  byModel: Record<string, SpecRecord>;
  record: (modelId: string, drafting: boolean, decode: number) => void;
  forget: (modelId: string) => void;
  recordAcceptance:(modelId:string,drafted:unknown,accepted:unknown)=>void;
  /** Should this model's speculative decoding be left off for this load? Marks the time it was first left off, and lets it be tried again later. */
  decide: (modelId: string, now?: number) => { off: boolean; note?: string };
}

const empty = (): SpecRecord => ({ on: { decode: 0, samples: 0 }, off: { decode: 0, samples: 0 } });
const fold = (s: Side, v: number): Side => ({ decode: s.samples > 0 ? s.decode * 0.7 + v * 0.3 : v, samples: s.samples + 1 });

export const useSpecBenefit = create<SpecState>()(persist((set) => ({
  byModel: {},
  record: (modelId, drafting, decode) => set((st) => {
    // A reply too short to time, or a number that cannot be a speed, says nothing.
    if (!modelId || !Number.isFinite(decode) || decode <= 0 || decode > 2000) return st;
    const cur = st.byModel[modelId] ?? empty();
    const next: SpecRecord = drafting ? { ...cur, on: fold(cur.on, decode) } : { ...cur, off: fold(cur.off, decode) };
    return { byModel: { ...st.byModel, [modelId]: next } };
  }),
  recordAcceptance:(modelId,drafted,accepted)=>set(st=>{
    if(!modelId||typeof drafted!=='number'||typeof accepted!=='number'||!Number.isSafeInteger(drafted)||!Number.isSafeInteger(accepted)||drafted<=0||accepted<0||accepted>drafted||drafted>1_000_000)return st;
    const current=st.byModel[modelId]??empty();
    const a=current.acceptance??{drafted:0,accepted:0,replies:0};
    const scale=a.drafted>10_000_000?0.5:1;
    return {byModel:{...st.byModel,[modelId]:{...current,acceptance:{drafted:Math.floor(a.drafted*scale)+drafted,accepted:Math.floor(a.accepted*scale)+accepted,replies:a.replies+1}}}};
  }),
  forget: (modelId) => set((st) => { const { [modelId]: _drop, ...rest } = st.byModel; return { byModel: rest }; }),
  decide: (modelId, now = Date.now()) => {
    const r = useSpecBenefit.getState().byModel[modelId];
    const v = specVerdict(r);
    if (v.kind !== 'hurts' || !r) return { off: false };
    const since = r.offSince ?? now;
    if (now - since >= RETRY_AFTER_MS) {
      // Long enough: try it again. Its measurements start over, so the new ones decide.
      set((st) => ({ byModel: { ...st.byModel, [modelId]: { on: { decode: 0, samples: 0 }, off: r.off } } }));
      return { off: false };
    }
    if (r.offSince === undefined) set((st) => ({ byModel: { ...st.byModel, [modelId]: { ...r, offSince: since } } }));
    return { off: true, note: `MTP drafting was left off for this model because it made replies about ${v.percent}% slower on this phone. It is tried again after a while, or when you switch it on yourself.` };
  },
}), { name: 'atlas-spec-benefit', storage: createJSONStorage(() => AsyncStorage), partialize: (s) => ({ byModel: s.byModel }) }));

/** How long speculative decoding stays off for a model it slowed down, before it is tried again. */
export const RETRY_AFTER_MS = 14 * 24 * 60 * 60 * 1000;

/** Replies needed on each side before a comparison means anything. */
export const MIN_SAMPLES = 3;
/** Within this share of equal is "no real difference". */
const SAME_WITHIN = 0.08;

export type SpecVerdict = { kind: 'unknown' } | { kind: 'helps' | 'hurts' | 'same'; percent: number };

/** Pure: the comparison from what was measured. */
export function specVerdict(r: SpecRecord | undefined): SpecVerdict {
  if (!r || r.on.samples < MIN_SAMPLES || r.off.samples < MIN_SAMPLES || r.off.decode <= 0) return { kind: 'unknown' };
  const ratio = r.on.decode / r.off.decode;
  const percent = Math.round(Math.abs(ratio - 1) * 100);
  if (ratio >= 1 + SAME_WITHIN) return { kind: 'helps', percent };
  if (ratio <= 1 - SAME_WITHIN) return { kind: 'hurts', percent };
  return { kind: 'same', percent };
}

/** One plain sentence for the model card, or null while there is not enough to say. */
export function describeSpec(modelId: string, record: SpecRecord | undefined = useSpecBenefit.getState().byModel[modelId]): string | null {
  const v=specVerdict(record),a=record?.acceptance;
  const measured=v.kind==='unknown'?'':v.kind==='helps'?`Measured on this phone: replies are written about ${v.percent}% faster with it.`:v.kind==='hurts'?`Measured on this phone: replies are written about ${v.percent}% slower with it. Turning it off may be faster.`:'Measured on this phone: no clear difference in speed with it.';
  const acceptance=a&&a.drafted>0?`Native draft acceptance: ${Math.round(100*a.accepted/a.drafted)}% (${a.accepted.toLocaleString()} of ${a.drafted.toLocaleString()} tokens).`:'';
  return [measured,acceptance].filter(Boolean).join(' ')||null;
}

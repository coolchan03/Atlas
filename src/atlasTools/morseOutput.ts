import { morseTimeline } from './morse';

/** One thing that shows or sounds a Morse signal: the screen, the torch, or a tone. */
export interface SignalOutput {
  set(on: boolean): void;
  release(): void;
}

/** Timer functions, injected so the player can be tested without real time. */
export interface SignalTimers {
  later(fn: () => void, ms: number): unknown;
  cancel(handle: unknown): void;
}

export const browserTimers: SignalTimers = {
  later: (fn, ms) => setTimeout(fn, ms),
  cancel: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/** Plays the on/off timeline (see morseTimeline) on every output, repeating until stopped. */
export interface SignalPlayOptions {
  outputs: SignalOutput[];
  timers: SignalTimers;
  unitMs: number;
}

export function playSignal(
  steps: { on: boolean; units: number }[],
  { outputs, timers, unitMs }: SignalPlayOptions,
): { stop(): void } {
  let index = 0;
  let stopped = false;
  let handle: unknown = null;
  const tick = () => {
    if (stopped || steps.length === 0) return;
    const step = steps[index % steps.length];
    index += 1;
    outputs.forEach((out) => out.set(step.on));
    handle = timers.later(tick, step.units * unitMs);
  };
  tick();
  return {
    stop() {
      stopped = true;
      if (handle !== null) timers.cancel(handle);
      handle = null;
      outputs.forEach((out) => { out.set(false); out.release(); });
    },
  };
}

/** The torch. `setTorch` is supplied by the caller, which owns the device module. */
export function torchOutput(setTorch: (on: boolean) => void): SignalOutput {
  return { set: setTorch, release: () => setTorch(false) };
}

/** A steady tone through the phone speaker. Silent if the audio engine is unavailable. */
export function toneOutput(frequencyHz = 650): SignalOutput {
  let ctx: any = null;
  let osc: any = null;
  let gain: any = null;
  const ensure = (): boolean => {
    if (ctx) return true;
    try {
      const { AudioContext } = require('react-native-audio-api');
      ctx = new AudioContext();
      osc = ctx.createOscillator();
      gain = ctx.createGain();
      osc.frequency.value = frequencyHz;
      gain.gain.value = 0;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      return true;
    } catch {
      ctx = null;
      return false;
    }
  };
  return {
    set(on: boolean) {
      if (ensure()) gain.gain.value = on ? 0.5 : 0;
    },
    release() {
      try {
        osc?.stop();
        ctx?.close?.();
      } catch {
        // The engine may already be closed; nothing else to undo.
      }
      ctx = null;
      osc = null;
      gain = null;
    },
  };
}

export const morseSteps = (text: string) => morseTimeline(text, true);

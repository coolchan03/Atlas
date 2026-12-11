import { morseSteps, playSignal, SignalOutput, SignalTimers, torchOutput } from '../../../src/atlasTools/morseOutput';

function fakeTimers() {
  const queue: { fn: () => void; ms: number; id: number }[] = [];
  let next = 1;
  const timers: SignalTimers = {
    later: (fn, ms) => { const id = next++; queue.push({ fn, ms, id }); return id; },
    cancel: (handle) => { const i = queue.findIndex((q) => q.id === handle); if (i >= 0) queue.splice(i, 1); },
  };
  const runNext = () => { const item = queue.shift(); item?.fn(); return item?.ms; };
  return { timers, runNext, pending: () => queue.length };
}

function recorder(): SignalOutput & { seen: boolean[]; released: boolean } {
  const out = { seen: [] as boolean[], released: false, set(on: boolean) { out.seen.push(on); }, release() { out.released = true; } };
  return out;
}

describe('morse signal player', () => {
  it('turns the outputs on and off along the SOS timeline and waits the right time', () => {
    const steps = morseSteps('SOS');
    const out = recorder();
    const clock = fakeTimers();
    playSignal(steps, { outputs: [out], timers: clock.timers, unitMs: 100 });
    expect(out.seen).toEqual([true]);
    expect(clock.runNext()).toBe(steps[0].units * 100);
    expect(out.seen).toEqual([true, false]);
  });

  it('repeats the timeline until stopped, then turns everything off and releases it', () => {
    const steps = morseSteps('E');
    const out = recorder();
    const clock = fakeTimers();
    const player = playSignal(steps, { outputs: [out], timers: clock.timers, unitMs: 100 });
    for (let i = 0; i < steps.length * 2; i += 1) clock.runNext();
    expect(out.seen.slice(0, steps.length)).toEqual(out.seen.slice(steps.length, steps.length * 2));
    player.stop();
    expect(out.seen[out.seen.length - 1]).toBe(false);
    expect(out.released).toBe(true);
    expect(clock.pending()).toBe(0);
  });

  it('never turns a signal on when the text has no Morse letters', () => {
    const out = recorder();
    const clock = fakeTimers();
    playSignal(morseSteps('???'), { outputs: [out], timers: clock.timers, unitMs: 100 });
    expect(out.seen.every((on) => on === false)).toBe(true);
  });

  it('drives the torch through the same output contract and switches it off on release', () => {
    const calls: boolean[] = [];
    const torch = torchOutput((on) => calls.push(on));
    torch.set(true);
    torch.release();
    expect(calls).toEqual([true, false]);
  });
});

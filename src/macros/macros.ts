/**
 * Macros for the Windows app: a list of steps (an action for the PC, or a wait) that can be recorded from what Atlas did, built by hand,
 * edited and replayed. A macro is only a list; every step still goes through the app's own check and asks the person (showing exactly what
 * it will do) when it runs. Only actions that are safe to repeat can be in a macro: nothing that deletes, stops programs, writes files or
 * puts the PC to sleep. Recording notes what Atlas itself did (for you or the AI); it does not watch your own mouse or keyboard.
 */
export interface MacroStep { action: string; args: Record<string, unknown> }
export interface Macro { id: string; name: string; steps: MacroStep[]; createdAt: number }

export const WAIT = 'wait';
export const MAX_STEPS = 60;
export const MAX_WAIT_SECONDS = 120;

/** What may be in a macro. */
export const MACRO_ACTIONS = new Set([
  WAIT, 'windows.focus', 'mouse.move', 'mouse.click', 'mouse.scroll', 'keys.type', 'keys.press', 'clipboard.write', 'open.target', 'apps.launch',
  'notify', 'shell.run', 'browser.open', 'browser.click', 'browser.type', 'browser.close', 'audio.volume', 'power.lock',
]);

const q = (v: unknown): string => JSON.stringify(String(v ?? ''));

const STEP_TEXT: Record<string, (a: Record<string, unknown>) => string> = {
  [WAIT]: (a) => `Wait ${Number(a.seconds)} second${Number(a.seconds) === 1 ? '' : 's'}`,
  'windows.focus': (a) => `Bring the window ${q(a.title)} to the front`,
  'mouse.move': (a) => `Move the mouse to ${Number(a.x)}, ${Number(a.y)}`,
  'mouse.click': (a) => `${a.double ? 'Double-click' : 'Click'} ${a.button === 'right' ? 'right ' : ''}${a.x === undefined ? 'where the mouse is' : `at ${Number(a.x)}, ${Number(a.y)}`}`,
  'mouse.scroll': (a) => `Scroll ${Number(a.amount)}`,
  'keys.type': (a) => `Type ${q(String(a.text ?? '').slice(0, 60))}`,
  'keys.press': (a) => `Press ${q(a.keys)}`,
  'clipboard.write': (a) => `Put ${q(String(a.text ?? '').slice(0, 60))} on the clipboard`,
  'open.target': (a) => `Open ${q(a.target)}`,
  'apps.launch': (a) => `Start ${q(a.name)}${a.args ? ` ${q(a.args)}` : ''}`,
  notify: (a) => `Show the notification ${q(a.title)}`,
  'shell.run': (a) => `Run the command ${q(String(a.command ?? '').slice(0, 80))}`,
  'browser.open': (a) => `Open the page ${q(a.url)} in the Atlas browser`,
  'browser.click': (a) => `Click ${q(a.selector || a.text)} on the page`,
  'browser.type': (a) => `Type ${q(a.text)} into ${q(a.selector)} on the page`,
  'browser.close': () => 'Close the Atlas browser window',
  'audio.volume': (a) => `Volume ${String(a.action)}`,
  'power.lock': () => 'Lock the PC',
};

/** One line saying what a step does. */
export const describeStep = (s: MacroStep): string => STEP_TEXT[s.action]?.(s.args) ?? s.action;

/** Whether a step may be in a macro, with a sentence when not. A wait is 1 to 120 seconds. */
export function checkStep(s: MacroStep): string | null {
  if (!MACRO_ACTIONS.has(s.action)) return `"${s.action}" cannot be part of a macro (a macro only repeats safe actions: nothing that deletes, writes files, stops programs or sleeps the PC).`;
  if (s.action === WAIT) { const n = Number(s.args.seconds); return Number.isFinite(n) && n >= 1 && n <= MAX_WAIT_SECONDS ? null : `A wait must be 1 to ${MAX_WAIT_SECONDS} seconds.`; }
  return null;
}

/** Steps with the unsafe or invalid ones left out, and how many were dropped. */
export function cleanSteps(steps: MacroStep[]): { steps: MacroStep[]; dropped: number } {
  const ok = steps.filter((s) => s && typeof s.action === 'string' && s.args && typeof s.args === 'object' && !checkStep(s)).slice(0, MAX_STEPS);
  return { steps: ok, dropped: steps.length - ok.length };
}

export function moveStep(steps: MacroStep[], from: number, by: -1 | 1): MacroStep[] {
  const to = from + by;
  if (to < 0 || to >= steps.length) return steps;
  const next = steps.slice();
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

export interface StepOutcome { index: number; ok: boolean; error?: string }

/**
 * Plays the steps one after another. `call` does a PC action (and throws a sentence when it is refused or fails); `sleep` waits. It stops
 * at the first step that fails, including one the person said no to, and says which step that was.
 */
export async function playMacro(steps: MacroStep[], io: { call: (action: string, args: Record<string, unknown>) => Promise<unknown>; sleep: (ms: number) => Promise<void>; cancelled?: () => boolean; onStep?: (i: number) => void }): Promise<{ done: number; stoppedAt?: StepOutcome }> {
  const cleaned = cleanSteps(steps);
  if (cleaned.dropped) return { done: 0, stoppedAt: { index: 0, ok: false, error: `${cleaned.dropped} step(s) are not allowed in a macro. Remove them first.` } };
  for (const [i, s] of cleaned.steps.entries()) {
    if (io.cancelled?.()) return { done: i, stoppedAt: { index: i, ok: false, error: 'Stopped.' } };
    io.onStep?.(i);
    try {
      if (s.action === WAIT) await io.sleep(Number(s.args.seconds) * 1000);
      else { await io.call(s.action, s.args); await io.sleep(300); }
    } catch (e) { return { done: i, stoppedAt: { index: i, ok: false, error: String((e as Error)?.message ?? e) } }; }
  }
  return { done: cleaned.steps.length };
}

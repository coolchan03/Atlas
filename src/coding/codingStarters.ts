/** What a new coding chat offers: example jobs to tap, and a plain line about what code runs here. Pure. */
import { SANDBOX_LANGUAGES, type SandboxMode } from '../services/sandbox/languages';
import { currentTarget, type BuildTarget } from '../platform/featureSupport';

export const CODING_STARTERS: readonly string[] = [
  'Make a Python script that automates something',
  'Create a website',
  'Create something with JavaScript',
];

const names = (mode: SandboxMode): string => SANDBOX_LANGUAGES.filter((l) => l.mode === mode).map((l) => l.name).join(', ');

/** What the Coder can run, test or only write on this build, read from the sandbox's own language list. */
export function codingRunsHere(target: BuildTarget = currentTarget()): string {
  const sandbox = `Runs and tests here: ${names('run')}. Checked but not run: ${names('check')}. ${names('online')} run only if you turn on online compilers, which send the program off this device.`;
  if (target === 'windows') return `${sandbox} With a work folder, the Coder can also build and test with the tools installed on this PC.`;
  return `${sandbox} It can write other code, such as a native app, but cannot build or test it here.`;
}

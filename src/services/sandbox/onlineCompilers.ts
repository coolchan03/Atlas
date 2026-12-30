/**
 * Compiled languages the phone has no compiler for. When the person turns online compilers on, the program and its input are
 * sent to Compiler Explorer (godbolt.org, free, no account), which compiles and runs them and returns what they printed.
 * Nothing is sent while the switch is off or off-grid mode is on.
 */
import { offGridOn } from '../../atlasTools/offGridState';
import type { SandboxResult } from './codeSandbox';
import { SANDBOX_LIMITS } from './sandboxPage';

export type OnlineLanguageId = 'rust' | 'java' | 'kotlin' | 'dart' | 'go' | 'c' | 'cpp' | 'csharp' | 'swift';

interface OnlineLanguage { name: string; lang: string; compiler: string; prepare?: (code: string) => string }

export const ONLINE_LANGUAGES: Record<OnlineLanguageId, OnlineLanguage> = {
  rust: { name: 'Rust', lang: 'rust', compiler: 'r11010' },
  // The service compiles one file it names itself, so the class must not be declared public.
  java: { name: 'Java', lang: 'java', compiler: 'java2700', prepare: (code) => code.replace(/\bpublic\s+(?=(final\s+)?(class|record|enum|interface)\b)/g, '') },
  kotlin: { name: 'Kotlin', lang: 'kotlin', compiler: 'kotlinc2500' },
  dart: { name: 'Dart', lang: 'dart', compiler: 'dart3142' },
  go: { name: 'Go', lang: 'go', compiler: 'gl1260' },
  c: { name: 'C', lang: 'c', compiler: 'cg162' },
  cpp: { name: 'C++', lang: 'c++', compiler: 'g162' },
  csharp: { name: 'C#', lang: 'csharp', compiler: 'dotnet110csharpcoreclr' },
  swift: { name: 'Swift', lang: 'swift', compiler: 'swift644' },
};

export const ONLINE_OFF = 'Online compilers are off. Turn them on in Code sandbox settings to compile and run this.';
const ADDRESS = 'https://godbolt.org/api/compiler';
const WAIT_MS = 90_000;
const OUTPUT_LIMIT = 8_000;

interface Line { text?: string }
interface Reply { code?: number; didExecute?: boolean; stdout?: Line[]; stderr?: Line[]; buildResult?: { stderr?: Line[]; stdout?: Line[] } }

const text = (lines?: Line[]): string => (lines ?? []).map((l) => l.text ?? '').join('\n').slice(0, OUTPUT_LIMIT);

function readReply(reply: Reply): SandboxResult {
  if (!reply.didExecute) {
    const why = text(reply.buildResult?.stderr) || text(reply.buildResult?.stdout) || text(reply.stderr) || 'The program did not compile.';
    return { ok: false, output: '', error: why };
  }
  const output = [text(reply.stdout), text(reply.stderr)].filter(Boolean).join('\n');
  return reply.code === 0 ? { ok: true, output } : { ok: false, output, error: `The program ended with code ${reply.code}.` };
}

let running: AbortController | null = null;

export function stopOnlineRun(): void {
  running?.abort();
}

export async function runOnline(id: OnlineLanguageId, code: string, input = ''): Promise<SandboxResult> {
  if (offGridOn()) return { ok: false, output: '', error: 'Off-grid mode is on, so nothing was sent to an online compiler.' };
  if (code.length > SANDBOX_LIMITS.maxCodeChars) return { ok: false, output: '', error: 'The code is too long. Split it into smaller programs.' };
  const language = ONLINE_LANGUAGES[id];
  const controller = new AbortController();
  running = controller;
  const timer = setTimeout(() => controller.abort(), WAIT_MS);
  try {
    const response = await fetch(`${ADDRESS}/${language.compiler}/compile`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        source: language.prepare ? language.prepare(code) : code,
        lang: language.lang,
        allowStoreCodeDebug: false,
        options: { userArguments: '', compilerOptions: { executorRequest: true }, executeParameters: { args: [], stdin: input }, filters: { execute: true } },
      }),
    });
    if (!response.ok) return { ok: false, output: '', error: `The online compiler answered with error ${response.status}. Try again in a minute.` };
    return readReply((await response.json()) as Reply);
  } catch (e) {
    const stopped = (e as Error)?.name === 'AbortError';
    return { ok: false, output: '', error: stopped ? 'The run was stopped or took too long.' : 'Could not reach the online compiler. Check the internet connection.' };
  } finally {
    clearTimeout(timer);
  }
}

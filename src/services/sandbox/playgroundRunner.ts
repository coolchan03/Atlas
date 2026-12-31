/**
 * Runs one program in the built-in playground for the screen: JavaScript directly, Python after its syntax check,
 * TypeScript after compiling it on the phone. Stop cancels every pending engine. Reused by the code sandbox screen.
 */
import { codeSandbox, type SandboxResult } from './codeSandbox';
import { pythonSandbox } from './pythonSandbox';
import { typescriptCompiler, typescriptReport } from './typescriptCompiler';
import { pythonReport } from './pythonCheck';
import { isEngineLanguage, runEngine } from './runEngine';
import { ONLINE_OFF, runOnline, stopOnlineRun } from './onlineCompilers';
import { useSandboxBackends } from './sandboxBackends';
import type { PlaygroundLanguage } from './runtimeStatus';

export async function runPlaygroundProgram(language: PlaygroundLanguage, code: string, input = ''): Promise<SandboxResult> {
  if (language === 'python') {
    const syntax = pythonReport(code);
    if (!syntax.startsWith('Python check: no syntax problems')) return { ok: false, output: '', error: syntax };
    return pythonSandbox.run(code, input);
  }
  if (language === 'typescript') {
    const compiled = await typescriptCompiler.compile(code);
    if (!compiled.ok) {
      return {
        ok: false, output: '',
        error: compiled.problems.length ? typescriptReport(compiled.problems) : (compiled.error ?? 'The TypeScript compile failed.'),
      };
    }
    // Keep a single argument when there is no input, so callers and spies see the same simple call for JavaScript.
    return input ? codeSandbox.run(compiled.js, input) : codeSandbox.run(compiled.js);
  }
  if (isEngineLanguage(language)) return runEngine(language, code, input);
  if (language !== 'javascript') return useSandboxBackends.getState().onlineCompilers ? runOnline(language, code, input) : { ok: false, output: '', error: ONLINE_OFF };
  return input ? codeSandbox.run(code, input) : codeSandbox.run(code);
}

/** Stops whatever is running in the playground. */
export function stopPlayground(): void {
  codeSandbox.stop();
  pythonSandbox.stop();
  typescriptCompiler.stop();
  stopOnlineRun();
}

/** The run_code tool: the model writes a program, runs it in the playground, and reads what happened. */
import { codeSandbox } from './codeSandbox';

export async function runSandboxTool(args: Record<string, unknown>): Promise<string> {
  const code = String(args.code ?? '');
  if (!code.trim()) throw new Error('Missing required parameter: code');
  const result = await codeSandbox.run(code);
  if (result.ok) return result.output || 'The code ran and printed nothing.';
  const before = result.output ? `\nOutput before the error:\n${result.output}` : '';
  return `The code failed.\n${result.error ?? 'Unknown error.'}${before}`;
}

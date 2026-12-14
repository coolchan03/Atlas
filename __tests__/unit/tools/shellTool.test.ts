/** The shell tool exists only where the Windows desktop shell does, and reports the exit code and output of what it ran. */
import { getToolsAsOpenAISchema } from '../../../src/services/tools';
import { AVAILABLE_TOOLS } from '../../../src/services/tools/registry';
import { runShellTool, toolOfferedHere } from '../../../src/services/tools/shellTool';

const host = globalThis as { atlasHost?: unknown };
afterEach(() => { delete host.atlasHost; });
const spec = AVAILABLE_TOOLS.find((t) => t.id === 'run_shell')!;

it('is not offered on Android or the web, where there is no desktop shell', () => {
  expect(toolOfferedHere(spec)).toBe(false);
  expect(getToolsAsOpenAISchema(['run_shell'])).toEqual([]);
  return expect(runShellTool({ command: 'dir' })).resolves.toMatch(/only run in the Windows app/);
});

it('is offered in the Windows app and passes the command and folder to the shell', async () => {
  const run = jest.fn().mockResolvedValue({ code: 0, output: 'built ok\n' });
  host.atlasHost = { shell: { run } };
  expect(toolOfferedHere(spec)).toBe(true);
  expect(getToolsAsOpenAISchema(['run_shell'])).toHaveLength(1);
  const reply = await runShellTool({ command: 'npm run build', folder: 'C:\\work\\app' });
  expect(reply).toBe('Exit code 0.\nbuilt ok\n');
  expect(run).toHaveBeenCalledWith({ command: 'npm run build', cwd: 'C:\\work\\app', folders: [], enabled: true, approved: true });
});

it('says why a refused command did not run, and asks for a command when none is given', async () => {
  host.atlasHost = { shell: { run: jest.fn().mockResolvedValue({ __err: { message: 'Atlas does not run commands that do shutting down or restarting the PC.' } }) } };
  await expect(runShellTool({ command: 'shutdown /s' })).resolves.toMatch(/did not run: Atlas does not run commands/);
  await expect(runShellTool({})).rejects.toThrow(/Missing required parameter: command/);
});

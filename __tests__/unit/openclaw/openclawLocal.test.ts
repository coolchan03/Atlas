import { runOpenClawTool } from '../../../src/services/openclaw/openclawTool';
import * as settings from '../../../src/services/openclaw/openclawSettings';
import { localOpenClawStatus } from '../../../src/services/openclaw/openclawLocal';

type Host = { openclaw?: Record<string, unknown> };
const g = globalThis as { atlasHost?: Host };

describe('OpenClaw on the same computer (Windows app bridge)', () => {
  afterEach(() => { delete g.atlasHost; jest.restoreAllMocks(); });

  it('sends the task through the bridge with the saved agent and one shared session', async () => {
    jest.spyOn(settings, 'loadOpenClawAgent').mockResolvedValue('coder');
    const agent = jest.fn().mockResolvedValue({ ok: true, text: 'built it' });
    g.atlasHost = { openclaw: { agent, status: jest.fn() } };
    await expect(runOpenClawTool({ task: 'open the editor' })).resolves.toBe('built it');
    expect(agent).toHaveBeenCalledWith({ task: 'open the editor', agent: 'coder', session: 'atlas' });
  });

  it('reads a bridge failure back as text the model can use', async () => {
    jest.spyOn(settings, 'loadOpenClawAgent').mockResolvedValue('');
    g.atlasHost = { openclaw: { agent: jest.fn().mockResolvedValue({ ok: false, reason: 'timeout', message: 'OpenClaw did not finish within 600 seconds.' }), status: jest.fn() } };
    await expect(runOpenClawTool({ task: 'x' })).resolves.toBe('OpenClaw could not answer (timeout): OpenClaw did not finish within 600 seconds.');
  });

  it('falls back to the saved gateway address when OpenClaw is not installed here', async () => {
    jest.spyOn(settings, 'loadOpenClawAgent').mockResolvedValue('');
    jest.spyOn(settings, 'askSavedOpenClaw').mockResolvedValue({ ok: true, text: 'from gateway' } as never);
    g.atlasHost = { openclaw: { agent: jest.fn().mockResolvedValue({ ok: false, reason: 'not-installed', message: 'missing' }), status: jest.fn() } };
    await expect(runOpenClawTool({ task: 'x' })).resolves.toBe('from gateway');
  });

  it('uses only the gateway when there is no bridge, and reports no local status', async () => {
    jest.spyOn(settings, 'loadOpenClawAgent').mockResolvedValue('');
    jest.spyOn(settings, 'askSavedOpenClaw').mockResolvedValue({ ok: true, text: 'from gateway' } as never);
    await expect(runOpenClawTool({ task: 'x' })).resolves.toBe('from gateway');
    await expect(localOpenClawStatus()).resolves.toBeNull();
  });

  it('tells the person where to set it up when there is no bridge and nothing is saved', async () => {
    const reply = await runOpenClawTool({ task: 'list my files' });
    expect(reply).toContain('not set up yet');
    expect(reply).toContain('Settings');
    expect(reply).not.toContain('must start with');
  });

  it('an older desktop app without the command-line path is treated as no bridge', async () => {
    jest.spyOn(settings, 'loadOpenClawAgent').mockResolvedValue('');
    jest.spyOn(settings, 'askSavedOpenClaw').mockResolvedValue({ ok: true, text: 'from gateway' } as never);
    g.atlasHost = { openclaw: { chat: jest.fn() } };
    await expect(runOpenClawTool({ task: 'x' })).resolves.toBe('from gateway');
  });
});

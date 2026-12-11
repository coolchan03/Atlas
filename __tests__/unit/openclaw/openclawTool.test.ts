import { OPENCLAW_TOOL_SPECS, runOpenClawTool } from '../../../src/services/openclaw/openclawTool';
import * as settings from '../../../src/services/openclaw/openclawSettings';

describe('ask_openclaw tool', () => {
  afterEach(() => jest.restoreAllMocks());

  it('is declared with one required task parameter', () => {
    const [spec] = OPENCLAW_TOOL_SPECS;
    expect(spec.name).toBe('ask_openclaw');
    expect(spec.parameters.task.required).toBe(true);
  });

  it('rejects a call with no task', async () => {
    await expect(runOpenClawTool({})).rejects.toThrow('Missing required parameter: task');
    await expect(runOpenClawTool({ task: '   ' })).rejects.toThrow('Missing required parameter: task');
  });

  it('returns the reply text when the gateway answers', async () => {
    jest.spyOn(settings, 'askSavedOpenClaw').mockResolvedValue({ ok: true, text: 'done' } as never);
    await expect(runOpenClawTool({ task: 'list files' })).resolves.toBe('done');
  });

  it('returns the refusal as readable text instead of throwing', async () => {
    jest
      .spyOn(settings, 'askSavedOpenClaw')
      .mockResolvedValue({ ok: false, reason: 'refused', message: 'Token was not accepted.' } as never);
    await expect(runOpenClawTool({ task: 'x' })).resolves.toBe(
      'OpenClaw could not answer (refused): Token was not accepted.',
    );
  });
});

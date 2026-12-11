import { runOpenClawTool } from '../../../src/services/openclaw/openclawTool';

jest.mock('../../../src/services/openclaw/openclawSettings', () => ({
  askSavedOpenClaw: jest.fn(async () => ({ ok: false, reason: 'not-set-up', message: 'OpenClaw is not set up yet. Open Settings, then OpenClaw, and enter the computer address and token.' })),
}));

describe('ask_openclaw when nothing is saved', () => {
  it('tells the person where to set it up instead of a bad-address error', async () => {
    const reply = await runOpenClawTool({ task: 'list my files' });
    expect(reply).toContain('not set up yet');
    expect(reply).toContain('Settings');
    expect(reply).not.toContain('must start with');
  });
});

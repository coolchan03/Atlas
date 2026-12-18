import { runReverseApiTool } from '../../../src/coding/reverseApiTool';

// The desktop shell is the device boundary: it is faked, nothing else is.
describe('capture_api on the Windows app', () => {
  afterEach(() => {
    delete (globalThis as { atlasHost?: unknown }).atlasHost;
  });

  it('runs the CLI with the site and goal quoted, and reports the saved client and traffic file', async () => {
    const run = jest.fn(async (_req: { command: string }) => ({
      code: 0,
      output: JSON.stringify({ schema_version: 1, status: 'ok', run_id: 'r1', har_path: 'C:\\w\\r1.har', script_path: 'C:\\w\\api_client.py' }),
    }));
    (globalThis as { atlasHost?: unknown }).atlasHost = { shell: { run } };

    const reply = await runReverseApiTool({ url: 'https://example.com/jobs', goal: "fetch all jobs, don't stop" });

    const command = String(run.mock.calls[0][0].command);
    expect(command).toContain("--url 'https://example.com/jobs'");
    expect(command).toContain("--prompt 'fetch all jobs, don''t stop'");
    expect(command).toContain('--json');
    expect(reply).toContain('C:\\w\\api_client.py');
    expect(reply).toContain('C:\\w\\r1.har');
  });
});

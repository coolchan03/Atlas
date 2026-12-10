import { describeGate, planBuildGate, runBuildGate } from '../../../src/coding/buildGate';

describe('sandboxed build gate', () => {
  it('reports a failing command as failed, never as passed, and skips the steps after it', async () => {
    const plan = planBuildGate('atlas', { build: 'npm run build', test: 'npx jest __tests__/unit/coding' });
    const ran: string[] = [];
    const report = await runBuildGate(plan, async (command) => {
      ran.push(command);
      return command.startsWith('npm run build') ? { exitCode: 1, output: 'build error' } : { exitCode: 0, output: '' };
    });

    expect(ran).toEqual(['npm run build']);
    expect(report.status).toBe('failed');
    expect(report.steps.map((s) => s.status)).toEqual(['failed', 'skipped']);
    expect(describeGate(report)).toBe('atlas: build gate failed at build');
    expect(describeGate(report)).not.toContain('passed');
  });
});

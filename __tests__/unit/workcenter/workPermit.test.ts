/** AG-021: work permit summary is honest about permissions, writable roots, elevation and Stop. */
import { describeWorkPermit } from '../../../src/workcenter/approvals';

describe('describeWorkPermit', () => {
  it('lists saved permissions, waiting approvals, roots and the Stop label', () => {
    const summary = describeWorkPermit({
      allowedTools: ['run_shell', 'write_file'], alwaysAllowed: ['email'], pendingCount: 2,
      writableRoots: ['C:/Projects/Books'], runGranted: true, killSwitchEngaged: false, platform: 'windows',
    });
    expect(summary.allowedToolCount).toBe(3);
    expect(summary.stopLabel).toBe('Stop all work');
    expect(summary.stopped).toBe(false);
    expect(summary.lines.join('\n')).toMatch(/Waiting for your yes: 2 steps/);
    expect(summary.lines.join('\n')).toMatch(/Already allowed: email, run_shell, write_file/);
    expect(summary.lines.join('\n')).toMatch(/Writable roots for this project: C:\/Projects\/Books/);
    expect(summary.lines.join('\n')).toMatch(/Windows elevated actions: not allowed/);
    expect(summary.lines.join('\n')).toMatch(/coding chat may build, edit and run tests/);
  });

  it('does not list Windows elevated actions on Android, iOS or the web', () => {
    for (const platform of ['android', 'ios', 'web']) {
      const summary = describeWorkPermit({ platform });
      expect(summary.lines.join('\n')).not.toMatch(/Windows elevated actions/);
    }
    expect(describeWorkPermit({}).lines.join('\n')).not.toMatch(/Windows elevated actions/);
  });

  it('shows stopped state and default limits when no roots or permissions are set', () => {
    const summary = describeWorkPermit({ killSwitchEngaged: true });
    expect(summary.stopLabel).toBe('Release stop');
    expect(summary.stopped).toBe(true);
    expect(summary.lines.join('\n')).toMatch(/Stopped: all tool use is paused/);
    expect(summary.lines.join('\n')).toMatch(/No saved tool permissions/);
    expect(summary.lines.join('\n')).toMatch(/Writable roots: not limited here/);
  });
});

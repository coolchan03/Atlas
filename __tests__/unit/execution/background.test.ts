import { backgroundNote, backgroundSupport } from '../../../src/execution/background';

describe('platform background execution rules (A04)', () => {
  it('Android: closed-app work is only scheduled tasks, and only when the scheduler bridge exists and is enabled', () => {
    const off = backgroundSupport({ platform: 'android', androidScheduler: true, androidSchedulerEnabled: false });
    expect(off.canContinueClosed).toBe(false);
    expect(off.canContinueUnfocused).toBe(true);
    expect(off.closedKinds).toEqual([]);
    expect(off.reason).toContain('Scheduled tasks');
    const on = backgroundSupport({ platform: 'android', androidScheduler: true, androidSchedulerEnabled: true });
    expect(on.canContinueClosed).toBe(true);
    expect(on.closedKinds).toEqual(['schedule']);
    expect(on.reason).toContain('Chat goals, long runs, teams and coding jobs continue only while the app is open');
    expect(on.limits.join(' ')).toContain('using the local model');
    expect(backgroundSupport({ platform: 'android', androidScheduler: false }).canContinueClosed).toBe(false);
  });

  it('Windows: background work runs only while the host process is alive, never after the app exits', () => {
    const running = backgroundSupport({ platform: 'windows', windowsHostWorker: true });
    expect(running.canContinueClosed).toBe(false);
    expect(running.canContinueUnfocused).toBe(true);
    expect(running.reason).toContain('while the Atlantis process is running');
    const closed = backgroundSupport({ platform: 'windows', windowsHostWorker: false });
    expect(closed.canContinueUnfocused).toBe(false);
    expect(closed.reason).toBe('Work runs only while the Atlantis desktop app is open.');
  });

  it('Web and iOS: no closed-app execution and the limits are stated plainly', () => {
    const web = backgroundSupport({ platform: 'web', webTabOpen: true });
    expect(web.canContinueClosed).toBe(false);
    expect(web.canContinueUnfocused).toBe(true);
    expect(web.reason).toContain('browser tab');
    expect(web.limits.join(' ')).toContain('Closing or suspending the tab');
    expect(backgroundSupport({ platform: 'web', webTabOpen: false }).canContinueUnfocused).toBe(false);
    const ios = backgroundSupport({ platform: 'ios' });
    expect(ios.canContinueClosed).toBe(false);
    expect(ios.canContinueUnfocused).toBe(false);
  });

  it('gives a plain job line saying whether work can go on after the app closes', () => {
    expect(backgroundNote({ platform: 'android', androidScheduler: true, androidSchedulerEnabled: true })).toMatch(/^Can continue in background:/);
    expect(backgroundNote({ platform: 'web', webTabOpen: true })).toMatch(/^Cannot continue after the app closes:/);
    expect(backgroundNote({ platform: 'windows', windowsHostWorker: true })).toMatch(/^Cannot continue after the app closes:/);
  });
});

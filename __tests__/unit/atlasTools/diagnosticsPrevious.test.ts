/** The device info block carries how the launch before it ended, so a crash is still explained after the app is reopened. */
import { formatDiagnostics, type DiagnosticsInput } from '../../../src/atlasTools/diagnostics';

const base: DiagnosticsInput = {
  app: '0.0.261 (build 1)',
  device: { model: 'Phone', os: 'Android 17', ramGB: 12, freeGB: 6, soc: 'Qualcomm', cores: 8, fastThreads: 6 },
  gpus: [], settings: { backend: 'cpu', threads: 6, context: 8192, gpuLayers: 20, flashAttn: true, cache: 'q4_0', warmUp: true },
  model: null, running: null, speed: null, tuned: false, lastCall: null,
};

it('prints the load health, how the last launch ended and its last lines', () => {
  const text = formatDiagnostics({ ...base, previous: {
    health: 'Atlas closed while writing a reply. The reply was reading a prompt of 91000 characters in 2 messages.',
    ended: 'stopped while running with no error recorded (a native crash, or the phone ran out of memory)',
    tail: ['2026-12-13T01:00:00Z LOG [LONG-MSG] splitting 91000 chars into 4 parts'],
    exit: 'Android closed Atlas because the phone ran out of memory; it held about 9100 MB',
    lastMemory: '0.4 GB free of 14.8 GB',
  } });
  expect(text).toMatch(/What Android recorded for it: Android closed Atlas because the phone ran out of memory/);
  expect(text).toMatch(/Its last memory reading: 0\.4 GB free of 14\.8 GB/);
  expect(text).toMatch(/prompt of 91000 characters in 2 messages/);
  expect(text).toMatch(/The launch before this one ended: stopped while running/);
  expect(text).toMatch(/Its last 1 lines:\n.*LONG-MSG/);
});

it('adds nothing when there is no earlier launch information', () => {
  expect(formatDiagnostics(base)).not.toMatch(/launch before this one/);
});

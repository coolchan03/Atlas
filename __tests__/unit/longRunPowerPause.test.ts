import { powerPauseReason } from '../../src/longrun/powerPause';
const base = { enabled: true, battery: 15, threshold: 20, charging: false, hot: false };
it('pauses only when opted in and pressure is observed', () => {
  expect(powerPauseReason(base)).toContain('battery');
  expect(powerPauseReason({ ...base, charging: true })).toBeUndefined();
  expect(powerPauseReason({ ...base, battery: -1 })).toBeUndefined();
  expect(powerPauseReason({ ...base, battery: null })).toBeUndefined();
  expect(powerPauseReason({ ...base, enabled: false, hot: true })).toBeUndefined();
  expect(powerPauseReason({ ...base, charging: true, hot: true })).toContain('hot');
});

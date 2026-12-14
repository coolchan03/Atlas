/**
 * Joining a pairing while the minute-by-minute sync is still busy waits for it instead of failing at once with
 * "A sync is already running". The native module is the device boundary, so it is the only fake.
 */
it('waits for a running sync, then pairs', async () => {
  const RN = require('react-native');
  RN.Platform.OS = 'android';
  const pair = jest.fn(async () => ({ payload: '{"error":"stop here"}', peerId: 'p1' }));
  RN.NativeModules.AtlasNearbySync = { start: jest.fn(async () => true), stop: jest.fn(), peers: jest.fn(async () => []), pair, addListener: jest.fn(), removeListeners: jest.fn() };
  const { nearbySync } = require('../../../src/services/nearbySync');
  const s = nearbySync as any;
  Object.assign(s, { enabled: true, running: true, active: true, busy: true });
  setTimeout(() => { s.busy = false; }, 600);
  // The fake answers with an error so the test stops right after the pair call; what matters is that pair was reached.
  await expect(nearbySync.joinInvitation('atlas://pair?x')).rejects.toThrow('stop here');
  expect(pair).toHaveBeenCalledTimes(1);
  expect(s.pairing).toBe(false);
  expect(s.busy).toBe(false);
});

it('answers the other phone within its 105 second wait, even when the person is slow and an old sync never ends', async () => {
  jest.useFakeTimers();
  const RN = require('react-native');
  RN.Platform.OS = 'android';
  const respond = jest.fn(async () => undefined);
  RN.NativeModules.AtlasNearbySync = { start: jest.fn(async () => true), stop: jest.fn(), peers: jest.fn(async () => []), respond, addListener: jest.fn(), removeListeners: jest.fn() };
  const { nearbySync } = require('../../../src/services/nearbySync');
  const s = nearbySync as any;
  Object.assign(s, { enabled: true, running: true, active: true, busy: true, inviteLink: 'atlas://pair?invite', isLocked: () => false });
  const started = Date.now();
  const handling = s.incoming({ requestId: 'r1', peerId: 'p2', payload: '{}', newPair: true });
  // The person confirms 70 s in. Checked one after the other, the 45 s wait for the old sync then ran to 115 s.
  await jest.advanceTimersByTimeAsync(70_000); nearbySync.answerPairing(true);
  await jest.advanceTimersByTimeAsync(1_000);
  await handling;
  expect(Date.now() - started).toBeLessThan(80_000);
  expect(respond).toHaveBeenCalledWith('r1', expect.stringContaining('still running'));
  s.busy = false;
  jest.useRealTimers();
});

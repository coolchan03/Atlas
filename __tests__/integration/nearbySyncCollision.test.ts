/**
 * Two paired devices that sync each other at the same moment each answer "Another synchronization is in progress". They used
 * to fail again on every fixed 60-second tick; now the refused device tries again a few seconds later, and each device polls at
 * its own rate. Fakes only the native sync module (the device boundary).
 */
export {};
const peer = { id: 'peer5678abcd', address: '192.168.1.9' };

function load(sync: jest.Mock) {
  const RN = require('react-native');
  RN.Platform.OS = 'android';
  RN.NativeModules.AtlasNearbySync = {
    start: jest.fn(async () => ({ deviceId: 'mine1234abcd', address: '192.168.1.5', port: 47839 })),
    stop: jest.fn(async () => true), peers: jest.fn(async () => [peer]), sync,
    respond: jest.fn(async () => true), addListener: jest.fn(), removeListeners: jest.fn(),
  };
  const { nearbySync } = require('../../src/services/nearbySync');
  return nearbySync as any;
}
const reply = (payload: string) => ({ peerId: peer.id, payload, transport: 'wifi' });
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

afterEach(() => jest.restoreAllMocks());

it('tries again a few seconds after the other device refused because it was syncing too', async () => {
  const sync = jest.fn()
    .mockResolvedValueOnce(reply('{"error":"Another synchronization is in progress"}'))
    .mockResolvedValue(reply('{"error":"stop here"}'));
  const s = load(sync);
  Object.assign(s, { enabled: true, running: true, active: true, busy: false, pairing: false, deviceId: 'mine1234abcd', isLocked: () => false });
  jest.spyOn(Math, 'random').mockReturnValue(0); // the shortest retry wait: one second
  await s.syncAll();
  expect(sync).toHaveBeenCalledTimes(1);
  await wait(2_500);
  expect(sync).toHaveBeenCalledTimes(2);
  // Any other failure waits for the next regular sync, not a quick retry.
  await wait(2_500);
  expect(sync).toHaveBeenCalledTimes(2);
  s.running = false;
});

it('polls at a per-device rate instead of a fixed minute', async () => {
  const s = load(jest.fn(async () => reply('{"error":"stop here"}')));
  Object.assign(s, { enabled: false, running: false, active: true, isLocked: () => false });
  jest.spyOn(Math, 'random').mockReturnValue(0.1);
  const timers = jest.spyOn(global, 'setInterval');
  await s.setEnabled(true);
  const pollTimes = timers.mock.calls.map((call) => call[1]).filter((ms) => typeof ms === 'number' && ms >= 50_000);
  expect(pollTimes).toContain(52_000); // 50 s + this device's random part (a tenth of 20 s)
  await s.setEnabled(false);
});

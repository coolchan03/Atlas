/** Last successful sync time per paired device: saved locally, shown beside that device, and removed on unpair. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { peerSyncLabel } from '../../../src/services/nearbySync/peerName';

function load() {
  jest.resetModules();
  const RN = require('react-native');
  RN.Platform.OS = 'android';
  RN.NativeModules.AtlasNearbySync = {
    start: jest.fn(async () => ({ deviceId: 'mine1234abcd', name: 'Android device', address: '192.168.1.5', port: 47839 })),
    stop: jest.fn(async () => true), invitation: jest.fn(async () => 'atlas://sync?id=mine1234abcd&key=x'),
    pair: jest.fn(), sync: jest.fn(), respond: jest.fn(async () => true), peers: jest.fn(async () => []),
    unpair: jest.fn(async () => true), addListener: jest.fn(), removeListeners: jest.fn(),
  };
  const { nearbySync } = require('../../../src/services/nearbySync');
  return nearbySync as any;
}

beforeEach(async () => { await AsyncStorage.clear(); jest.restoreAllMocks(); });

it('labels last sync times in plain words', () => {
  const now = Date.parse('2027-01-05T12:00:00.000Z');
  const ago = (ms: number) => new Date(now - ms).toISOString();
  expect(peerSyncLabel(undefined, now)).toBe('Not synced yet');
  expect(peerSyncLabel('not a date', now)).toBe('Not synced yet');
  expect(peerSyncLabel(ago(20_000), now)).toBe('Synced just now');
  expect(peerSyncLabel(ago(5 * 60_000), now)).toBe('Synced 5 min ago');
  expect(peerSyncLabel(ago(2 * 3600_000), now)).toBe('Synced 2 hours ago');
  expect(peerSyncLabel(ago(26 * 3600_000), now)).toBe('Synced yesterday');
  expect(peerSyncLabel(ago(3 * 86400_000), now)).toBe('Synced 3 days ago');
});

it('loads saved peer times, keeps invalid rows out, and removes a device when unpaired', async () => {
  const saved = '2027-01-04T10:00:00.000Z';
  await AsyncStorage.setItem('atlas-sync-peer-last-sync-v1', JSON.stringify({ peer12345678: saved, broken: 'not a date' }));
  const s = load();
  await s.init();
  expect(s.getStatus().peerLastSync).toEqual({ peer12345678: saved });
  await s.unpair('peer12345678');
  expect(s.getStatus().peerLastSync).toEqual({});
  expect(JSON.parse((await AsyncStorage.getItem('atlas-sync-peer-last-sync-v1')) ?? '{}')).toEqual({});
});

it('records a successful sync for one peer and saves it', async () => {
  const s = load();
  await s.recordPeerSync('peer12345678');
  const recorded = s.getStatus().peerLastSync.peer12345678 as string;
  expect(Number.isFinite(Date.parse(recorded))).toBe(true);
  expect(JSON.parse((await AsyncStorage.getItem('atlas-sync-peer-last-sync-v1')) ?? '{}').peer12345678).toBe(recorded);
});

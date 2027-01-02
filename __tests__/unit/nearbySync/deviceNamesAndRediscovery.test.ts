/**
 * Friendly device names, peer aliases and recovery when an already-paired device's local address changes.
 * Fakes only the native module boundary; the sync service and its snapshot/retry logic are real.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { cleanDeviceName, peerLabel } from '../../../src/services/nearbySync/peerName';

const replyError = (message: string) => ({ peerId: 'peer12345678', payload: JSON.stringify({ error: message }), transport: 'wifi' });

function load(native: Record<string, unknown>) {
  jest.resetModules();
  const RN = require('react-native');
  RN.Platform.OS = 'android';
  RN.NativeModules.AtlasNearbySync = {
    start: jest.fn(async () => ({ deviceId: 'mine1234abcd', name: 'Android device', address: '192.168.1.5', port: 47839 })),
    stop: jest.fn(async () => true), invitation: jest.fn(async () => 'atlas://sync?id=peer12345678&key=x'),
    pair: jest.fn(), sync: jest.fn(), respond: jest.fn(async () => true),
    peers: jest.fn(async () => []), unpair: jest.fn(async () => true), addListener: jest.fn(), removeListeners: jest.fn(),
    ...native,
  };
  const { nearbySync } = require('../../../src/services/nearbySync');
  return nearbySync as any;
}

const armed = (s: any) => Object.assign(s, {
  enabled: true, running: true, active: true, busy: false, pairing: false,
  deviceId: 'mine1234abcd', isLocked: () => false,
});

beforeEach(async () => { await AsyncStorage.clear(); jest.restoreAllMocks(); });

describe('device names', () => {
  it('cleans names and shows an alias, then the sent name, then a short id', () => {
    expect(cleanDeviceName('  Sam\u0000s\n phone  ', 60)).toBe('Sam s phone');
    expect(peerLabel({ id: 'peer12345678', alias: 'Kitchen phone', name: 'Pixel 9' })).toBe('Kitchen phone');
    expect(peerLabel({ id: 'peer12345678', name: 'Pixel 9' })).toBe('Pixel 9');
    expect(peerLabel({ id: 'peer12345678' })).toBe('Device peer1234');
  });

  it('saves this device name and a peer alias, persists them, and keeps the sent peer name', async () => {
    const setDeviceName = jest.fn(async () => true);
    let peers = [{ id: 'peer12345678', address: '192.168.1.9', name: 'Pixel 9' }];
    const renamePeer = jest.fn(async (id: string, alias: string) => {
      peers = peers.map((p) => (p.id === id ? { ...p, alias: alias || undefined } : p));
      return true;
    });
    const s = load({ setDeviceName, renamePeer, peers: jest.fn(async () => peers) });
    await s.init();
    await s.setDeviceName('  Sam\'s phone  ');
    expect(setDeviceName).toHaveBeenCalledWith("Sam's phone");
    expect(s.getStatus().deviceName).toBe("Sam's phone");
    expect(await AsyncStorage.getItem('atlas-sync-device-name-v1')).toBe("Sam's phone");

    await s.refreshPeers();
    expect(peerLabel(s.getStatus().peers[0])).toBe('Pixel 9');
    await s.renamePeer('peer12345678', 'Kitchen phone');
    expect(renamePeer).toHaveBeenCalledWith('peer12345678', 'Kitchen phone');
    expect(peerLabel(s.getStatus().peers[0])).toBe('Kitchen phone');
    expect(s.getStatus().peers[0].name).toBe('Pixel 9');
    await s.renamePeer('peer12345678', '');
    expect(peerLabel(s.getStatus().peers[0])).toBe('Pixel 9');
  });

  it('loads saved names on start and sends the name to the native side before running', async () => {
    await AsyncStorage.setItem('atlas-sync-device-name-v1', 'Saved phone');
    await AsyncStorage.setItem('atlas-sync-peer-names-v1', JSON.stringify({ peer12345678: 'Office' }));
    const setDeviceName = jest.fn(async () => true);
    const s = load({ setDeviceName, peers: jest.fn(async () => [{ id: 'peer12345678', address: '192.168.1.9', name: 'Pixel 9' }]) });
    await s.init();
    expect(s.getStatus().deviceName).toBe('Saved phone');
    await s.refreshPeers();
    expect(peerLabel(s.getStatus().peers[0])).toBe('Office');
    await s.setEnabled(true);
    expect(setDeviceName).toHaveBeenCalledWith('Saved phone');
    await s.setEnabled(false);
  });
});

describe('already-paired sync recovery', () => {
  it('rediscovers a moved paired device and retries the sync once', async () => {
    let peers = [{ id: 'peer12345678', address: '192.168.1.50', name: 'Pixel 9' }];
    const sync = jest.fn()
      .mockRejectedValueOnce(new Error('connect ECONNREFUSED 192.168.1.50:47839'))
      .mockResolvedValueOnce(replyError('stop here'));
    const rediscover = jest.fn(async () => {
      peers = [{ ...peers[0], address: '192.168.1.77' }];
      return true;
    });
    const s = load({ sync, rediscover, peers: jest.fn(async () => peers) });
    armed(s);
    await expect(s.syncPeer('peer12345678')).rejects.toThrow('stop here');
    expect(rediscover).toHaveBeenCalledWith('peer12345678');
    expect(sync).toHaveBeenCalledTimes(2);
    expect(s.getStatus().peers[0].address).toBe('192.168.1.77');
  });

  it('retries when refreshed peer records hold a new address even if the native side has no rediscover method', async () => {
    const sync = jest.fn()
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce(replyError('stop here'));
    const s = load({ sync });
    // The peer list already put in the status differs from the saved record: the refresh exposes the moved address.
    s.status.peers = [{ id: 'peer12345678', address: '192.168.1.50' }];
    (require('react-native').NativeModules.AtlasNearbySync as any).peers = jest.fn(async () => [
      { id: 'peer12345678', address: '192.168.1.77' },
    ]);
    armed(s);
    await expect(s.syncPeer('peer12345678')).rejects.toThrow('stop here');
    expect(sync).toHaveBeenCalledTimes(2);
  });

  it('reports a background sync failure and clears the old error when retry starts', async () => {
    const peers = jest.fn()
      .mockRejectedValueOnce(new Error('local sync runtime stopped'))
      .mockResolvedValue([]);
    const s = load({ peers });
    armed(s);
    await expect(s.syncAll()).rejects.toThrow('local sync runtime stopped');
    expect(s.getStatus().lastError).toBe('local sync runtime stopped');
    await s.retrySync();
    expect(s.getStatus().lastError).toBeUndefined();
    expect(peers).toHaveBeenCalledTimes(2);
  });

  it('does not retry forever and reports a useful error when the paired device cannot be found', async () => {
    const sync = jest.fn().mockRejectedValue(new Error('connect ECONNREFUSED 192.168.1.50:47839'));
    const rediscover = jest.fn(async () => false);
    const s = load({ sync, rediscover, peers: jest.fn(async () => [{ id: 'peer12345678', address: '192.168.1.50' }]) });
    armed(s);
    await expect(s.syncPeer('peer12345678')).rejects.toThrow(/Could not reach the paired device at its saved address/);
    expect(rediscover).toHaveBeenCalledTimes(1);
    expect(sync).toHaveBeenCalledTimes(1);
    expect(s.getStatus().lastError).toMatch(/Could not reach the paired device/);
  });
});

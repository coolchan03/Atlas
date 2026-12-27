/**
 * The incoming-request event. The service used to listen for 'nearbyMessage' while the Android module emits
 * 'AtlasNearbyMessage' and the Windows app's shim re-emits the same name, so no device ever answered a sync or pairing request:
 * the other device waited 105 seconds and failed. The Windows app's react-native shim also reports Platform.OS 'android', so the
 * desktop must be recognised by its host bridge. Fakes only the device boundary (native module, emitter, host bridge).
 */
import fs from 'fs';
import path from 'path';

type Listener = (event: unknown) => void;
const root = path.resolve(__dirname, '../../..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');

function load(options: { os: string; host?: unknown }) {
  jest.resetModules();
  const listeners: Record<string, Listener> = {};
  class FakeEmitter {
    addListener(name: string, fn: Listener) { listeners[name] = fn; return { remove: () => { delete listeners[name]; } }; }
  }
  const rn = require('react-native');
  rn.Platform.OS = options.os;
  rn.NativeModules.AtlasNearbySync = { start: jest.fn(), addListener: jest.fn(), removeListeners: jest.fn() };
  Object.defineProperty(rn, 'NativeEventEmitter', { configurable: true, value: FakeEmitter });
  if (options.host) Object.defineProperty(globalThis, 'atlasHost', { configurable: true, value: options.host });
  else delete (globalThis as { atlasHost?: unknown }).atlasHost;
  const transport = require('../../../src/services/nearbySync/transport');
  return { transport, listeners, native: rn.NativeModules.AtlasNearbySync };
}

afterEach(() => {
  delete (globalThis as { atlasHost?: unknown }).atlasHost;
  require('react-native').Platform.OS = 'android';
});

it('listens for the event name the Android module and the desktop shim actually emit', () => {
  const { NEARBY_MESSAGE_EVENT } = load({ os: 'android' }).transport;
  expect(read('android/app/src/main/java/ai/offgridmobile/atlasdevice/AtlasNearbySyncModule.kt')).toContain(`.emit("${NEARBY_MESSAGE_EVENT}"`);
  expect(read('web/src/native/nearby.ts')).toContain(`bus.emit('${NEARBY_MESSAGE_EVENT}'`);
});

it('delivers an Android request to the service and stops on remove', () => {
  const { transport, listeners } = load({ os: 'android' });
  const received: unknown[] = [];
  const subscription = transport.nearbyEventListener((event: unknown) => received.push(event));
  const request = { requestId: 'r1', peerId: 'phone1234', payload: '{}', newPair: true };
  listeners.AtlasNearbyMessage(request);
  expect(received).toEqual([request]);
  expect(listeners.nearbyMessage).toBeUndefined();
  subscription.remove();
  expect(listeners.AtlasNearbyMessage).toBeUndefined();
});

it('uses the desktop host bridge on Windows even though the shim reports android', () => {
  let callback: Listener | undefined;
  const bridge = {
    start: jest.fn(), onMessage: jest.fn((fn: Listener) => { callback = fn; return () => { callback = undefined; }; }),
  };
  const { transport, listeners, native } = load({ os: 'android', host: { nearby: bridge } });
  const received: unknown[] = [];
  const subscription = transport.nearbyEventListener((event: unknown) => received.push(event));
  expect(bridge.onMessage).toHaveBeenCalledTimes(1);
  expect(Object.keys(listeners)).toEqual([]);
  callback?.({ requestId: 'r2', peerId: 'phone1234', payload: '{}', newPair: false });
  expect(received).toHaveLength(1);
  subscription.remove();
  expect(callback).toBeUndefined();
  expect(transport.nearbyTransport()).toBe(bridge);
  expect(transport.nearbyTransport()).not.toBe(native);
  expect(transport.nearbyAvailable).toBe(true);
});

it('turns sync off in a plain web browser with no desktop host', () => {
  const { transport } = load({ os: 'web' });
  expect(transport.nearbyAvailable).toBe(false);
  expect(() => transport.nearbyTransport()).toThrow(/Windows desktop app/);
});

it('still uses the native module on Android when the app has no desktop bridge', () => {
  const { transport, native } = load({ os: 'android' });
  expect(transport.nearbyTransport()).toBe(native);
  expect(transport.nearbyAvailable).toBe(true);
});

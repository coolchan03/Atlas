import { NativeEventEmitter, NativeModules } from 'react-native';
import { nearbyAvailableFor } from './availability';
import { currentTarget } from '../../platform/featureSupport';

type NativeReply = { peerId: string; payload: string; transport: 'wifi' | 'bluetooth' };
type Peer = { id: string; address: string };
type Incoming = { requestId: string; peerId: string; payload: string; newPair: boolean };
type NativeNearby = {
  start(): Promise<{ deviceId: string; address: string; port: number }>;
  stop(): Promise<boolean>;
  invitation(): Promise<string>;
  pair(uri: string, payload: string): Promise<NativeReply>;
  sync(id: string, payload: string): Promise<NativeReply>;
  respond(requestId: string, payload: string): Promise<boolean>;
  peers(): Promise<Peer[]>;
  unpair(id: string): Promise<boolean>;
  addListener(eventName: string): void;
  removeListeners(count: number): void;
};
type DesktopNearby = Omit<NativeNearby, 'addListener' | 'removeListeners'> & {
  onMessage(callback: (event: Incoming) => void): () => void;
};

/**
 * The event a sync request from the other device arrives on. It must equal the name the Android module emits
 * (AtlasNearbySyncModule.kt) and the desktop web shim re-emits (web/src/native/nearby.ts); a different name means
 * this device never answers, and the other device waits 105 seconds and fails.
 */
export const NEARBY_MESSAGE_EVENT = 'AtlasNearbyMessage';

const hostBridge = (): DesktopNearby | undefined =>
  (globalThis as { atlasHost?: { nearby?: DesktopNearby } }).atlasHost?.nearby;

export const nearbyAvailable = nearbyAvailableFor(
  currentTarget() === 'android' ? 'android' : 'web',
  Boolean(NativeModules.AtlasNearbySync),
  Boolean((globalThis as { atlasHost?: unknown }).atlasHost),
);

// The Windows app's react-native shim reports Platform.OS 'android' (web/src/shims/react-native.ts), so the desktop is
// recognised by its host bridge, not by the platform name.
export function nearbyTransport(): NativeNearby {
  if (!nearbyAvailable) throw new Error('Offline sync needs the Windows desktop app or updated Android build.');
  const bridge = hostBridge();
  if (bridge) return bridge as unknown as NativeNearby;
  if (currentTarget() !== 'android') throw new Error('Offline sync needs the Windows desktop app.');
  return NativeModules.AtlasNearbySync as NativeNearby;
}

export function nearbyEventListener(onMessage: (event: Incoming) => void): { remove(): void } {
  const bridge = hostBridge();
  if (bridge || currentTarget() !== 'android') {
    const unsubscribe = bridge?.onMessage(onMessage);
    return { remove: () => unsubscribe?.() };
  }
  return new NativeEventEmitter(NativeModules.AtlasNearbySync).addListener(NEARBY_MESSAGE_EVENT, onMessage);
}

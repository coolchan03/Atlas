import { NativeEventEmitter, NativeModules, Platform } from 'react-native';
import { nearbyAvailableFor } from './availability';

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

const hostBridge = (): DesktopNearby | undefined =>
  (globalThis as { atlasHost?: { nearby?: DesktopNearby } }).atlasHost?.nearby;

export const nearbyAvailable = nearbyAvailableFor(
  Platform.OS,
  Boolean(NativeModules.AtlasNearbySync),
  Boolean((globalThis as { atlasHost?: unknown }).atlasHost),
);

export function nearbyTransport(): NativeNearby {
  if (!nearbyAvailable) throw new Error('Offline sync needs the Windows desktop app or updated Android build.');
  if (Platform.OS === 'web') {
    const bridge = hostBridge();
    if (!bridge) throw new Error('Offline sync needs the Windows desktop app.');
    return bridge as unknown as NativeNearby;
  }
  return NativeModules.AtlasNearbySync as NativeNearby;
}

export function nearbyEventListener(onMessage: (event: Incoming) => void): { remove(): void } {
  if (Platform.OS === 'web') {
    const unsubscribe = hostBridge()?.onMessage(onMessage);
    return { remove: () => unsubscribe?.() };
  }
  return new NativeEventEmitter(NativeModules.AtlasNearbySync).addListener('nearbyMessage', onMessage);
}

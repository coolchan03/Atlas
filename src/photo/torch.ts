import { NativeModules } from 'react-native';

/**
 * Flashlight for the Photo studio closeup. The native AtlasDevice module owns the camera torch;
 * a platform without it resolves to false so the caller can say the torch is unavailable.
 */
export async function setTorch(on: boolean): Promise<boolean> {
  const device: any = NativeModules.AtlasDevice;
  try {
    await device?.setTorch?.(on);
    return !!device?.setTorch;
  } catch {
    return false;
  }
}

/** QR pairing code scan. Split out of index.ts so the nearby sync service stays within the file-size limit. */
import { NativeModules, Platform } from 'react-native';
import { permissionHelp } from '../../platform/permissionHelp';

export const qrScanAvailable = Platform.OS === 'android' && Boolean(NativeModules.AtlasQrScanner);

/**
 * Opens the in-app camera to read the other phone's pairing code. Resolves the pairing link,
 * or null when the person closed the camera. Only Atlas pairing codes are accepted.
 */
export async function scanPairingCode(): Promise<string | null> {
  if (!qrScanAvailable) throw new Error('The QR scanner needs the updated Android build.');
  const { PermissionsAndroid } = require('react-native');
  const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA);
  if (granted === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
    throw new Error(`The camera is turned off for Atlantis. ${permissionHelp('camera')} Then scan again.`);
  }
  if (granted !== PermissionsAndroid.RESULTS.GRANTED) throw new Error('Camera permission is needed to scan the code.');
  return NativeModules.AtlasQrScanner.scan('atlas://sync?', 'Point the camera at the QR code on the other device');
}

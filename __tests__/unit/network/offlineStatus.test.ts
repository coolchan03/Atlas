/** The offline check reads the browser's own flag on the web and the device's network address on the phone. */
import { browserOnLine, ipLooksOffline, refreshNetworkStatus, useNetworkStatus } from '../../../src/services/networkStatus';
import { getIpAddress } from 'react-native-device-info';

const setNavigator = (value: Record<string, unknown>) => {
  Object.defineProperty(globalThis, 'navigator', { value, configurable: true });
};

beforeEach(() => {
  useNetworkStatus.setState({ offline: false });
  (getIpAddress as jest.Mock).mockResolvedValue('192.168.1.5');
  setNavigator({});
});

it('treats no address and loopback addresses as offline, and real addresses as online', () => {
  for (const ip of ['', '   ', '0.0.0.0', '127.0.0.1', '::1', undefined, null]) expect(ipLooksOffline(ip)).toBe(true);
  for (const ip of ['192.168.1.5', '10.0.0.2', '203.0.113.9', 'fe80::1']) expect(ipLooksOffline(ip)).toBe(false);
});

it('uses the browser flag when it exists on the web or the Windows app', async () => {
  setNavigator({ onLine: false });
  expect(browserOnLine()).toBe(false);
  await refreshNetworkStatus();
  expect(useNetworkStatus.getState().offline).toBe(true);
  (globalThis as any).navigator.onLine = true;
  await refreshNetworkStatus();
  expect(useNetworkStatus.getState().offline).toBe(false);
});

it('reads the device address on a phone and keeps the last state when the read fails', async () => {
  expect(browserOnLine()).toBeNull();
  (getIpAddress as jest.Mock).mockResolvedValueOnce('0.0.0.0');
  await refreshNetworkStatus();
  expect(useNetworkStatus.getState().offline).toBe(true);

  (getIpAddress as jest.Mock).mockResolvedValueOnce('10.0.0.8');
  await refreshNetworkStatus();
  expect(useNetworkStatus.getState().offline).toBe(false);

  (getIpAddress as jest.Mock).mockRejectedValueOnce(new Error('no native module'));
  await refreshNetworkStatus();
  expect(useNetworkStatus.getState().offline).toBe(false);
});

it('stays online on mobile data, where there is no Wi-Fi address', async () => {
  const { NativeModules } = require('react-native');
  const before = NativeModules.AtlasDevice;
  NativeModules.AtlasDevice = { agentEnvironment: jest.fn(async () => JSON.stringify({ online: true })) };
  (getIpAddress as jest.Mock).mockResolvedValue('0.0.0.0');
  useNetworkStatus.setState({ offline: true });
  await refreshNetworkStatus();
  expect(useNetworkStatus.getState().offline).toBe(false);
  NativeModules.AtlasDevice = before;
});

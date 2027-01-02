/** The IPv6 unspecified address means no usable address, like 0.0.0.0. */
import { ipLooksOffline } from '../../../src/services/networkStatus';

it('treats the IPv6 unspecified address as offline', () => {
  expect(ipLooksOffline('::')).toBe(true);
  expect(ipLooksOffline(' :: ')).toBe(true);
  expect(ipLooksOffline('fe80::1')).toBe(false);
});

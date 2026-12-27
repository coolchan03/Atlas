/** The Windows renderer reports a Windows PC, never an Android phone. */
it('reports Windows PC instead of Android for the desktop shell', () => {
  (globalThis as any).atlasHost = { platform: 'win32' };
  const DeviceInfo = require('../../../web/src/shims/device-info').default;
  expect(DeviceInfo.getSystemName()).toBe('Windows');
  expect(DeviceInfo.getSystemVersion()).not.toBe('14');
  expect(DeviceInfo.getBrand()).toBe('PC');
  expect(DeviceInfo.getModel()).toMatch(/Windows PC/);
  (globalThis as any).atlasHost = { platform: 'darwin' };
  expect(DeviceInfo.getSystemName()).toBe('macOS');
  expect(DeviceInfo.getBrand()).toBe('Apple');
  delete (globalThis as any).atlasHost;
  expect(DeviceInfo.getSystemName()).toBe('Web');
  expect(DeviceInfo.getBrand()).toBe('Web');
});

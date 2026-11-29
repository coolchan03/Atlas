/** The phone tools: they show up only where the native device module has the method, and call it with checked arguments. Only the native module is faked. */
import { installNativeBoundary } from '../harness/nativeBoundary';

function setup(device?: Record<string, unknown>) {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  const RN = require('react-native');
  RN.NativeModules.AtlasDevice = device;
  const RNFS = require('react-native-fs');
  RNFS.ExternalDirectoryPath = '/ext';
  const tools = require('../../src/aitools/registry');
  tools.resetToolGuards();
  return { tools, call: (name: string, args: object, ctx: object = { confirm: async () => true }): Promise<any> => tools.callTool(name, args, ctx) };
}

it('is absent where the device module lacks the methods', async () => {
  const { tools, call } = setup({});
  expect(tools.findTools('turn on the flashlight').map((s: any) => s.name)).not.toContain('device_torch');
  expect((await call('device_torch', { on: true })).error).toMatch(/does not have that/);
});

it('reports the phone status, switches the torch (after asking) and shares a workspace file by name', async () => {
  const shared: unknown[][] = [];
  const torch: boolean[] = [];
  const { tools, call } = setup({
    getThermalStatus: async () => 'moderate', getBatteryTemperature: async () => 38.5, storageVolumes: async () => [{ name: 'Internal', total: 128e9, free: 40.2e9 }],
    setTorch: async (on: boolean) => { torch.push(on); }, shareFile: async (...a: unknown[]) => { shared.push(a); },
  });
  expect(tools.findTools('is my phone overheating').map((s: any) => s.name)).toContain('device_status');
  expect((await call('device_status', {})).result).toEqual({ battery: 38.5, thermal: 'moderate', storage: [{ name: 'Internal', totalGB: 128, freeGB: 40.2 }] });
  expect((await call('device_torch', { on: true }, {})).error).toMatch(/needs the person's permission/);
  expect(torch).toEqual([]);
  expect((await call('device_torch', { on: true })).result).toEqual({ torch: true });
  expect((await call('device_share', { name: '../secret.txt' })).error).toMatch(/just the file name/);
  expect((await call('device_share', { name: 'Budget.csv', title: 'My budget' })).result).toEqual({ opened: true });
  expect(shared[0][0]).toMatch(/\/Workspace\/Budget\.csv$/);
});

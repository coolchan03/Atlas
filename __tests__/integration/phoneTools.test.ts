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

it('reports the phone status without passing on "cannot read it" values', async () => {
  const { tools, call } = setup({ getThermalStatus: async () => 2, getBatteryTemperature: async () => 38.5, storageVolumes: async () => [{ path: '/storage/emulated/0', removable: false, state: 'mounted', total: 128e9, free: 40.2e9 }] });
  expect(tools.findTools('is my phone overheating').map((s: any) => s.name)).toContain('device_status');
  expect((await call('device_status', {})).result).toEqual({ batteryTemperatureC: 38.5, thermalStatus: 'moderate', storage: [{ where: '/storage/emulated/0', removable: false, totalGB: 128, freeGB: 40.2 }] });
  const blind = setup({ getThermalStatus: async () => -1, getBatteryTemperature: async () => -999, storageVolumes: async () => [] });
  expect((await blind.call('device_status', {})).result).toEqual({ batteryTemperatureC: null, thermalStatus: null, storage: [] });
});

it('asks with the actual action before the torch or a share, and reports a torch that did not light', async () => {
  const shared: unknown[][] = [];
  const asked: string[] = [];
  let lit = true;
  const { call, tools } = setup({ getThermalStatus: async () => 0, setTorch: async () => lit, shareFile: async (...a: unknown[]) => { shared.push(a); } });
  const yes = { confirm: async (t: string, m: string) => { asked.push(`${t} | ${m}`); return true; } };
  expect((await call('device_torch', { on: true }, {})).error).toMatch(/no way to ask/);
  expect((await call('device_torch', { on: true }, { confirm: async () => false })).error).toMatch(/said no/);
  tools.resetToolGuards(); // the same refused call twice is blocked on purpose: start fresh
  expect((await call('device_torch', { on: true }, yes)).result).toEqual({ torch: true });
  lit = false;
  expect((await call('device_torch', { on: true }, yes)).error).toMatch(/no flashlight/);
  expect(asked[0]).toBe('Allow the AI to use the flashlight? | Turn the flashlight on.');
  expect((await call('device_share', { name: '../secret.txt' }, yes)).error).toMatch(/just the file name/);
  expect((await call('device_share', { name: 'Budget.csv', title: 'My budget' }, yes)).result).toEqual({ opened: true });
  expect(asked.at(-1)).toContain('"Budget.csv"');
  expect(shared[0][0]).toMatch(/\/Workspace\/Budget\.csv$/);
});

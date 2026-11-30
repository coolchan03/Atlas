/**
 * The AI's tools for the phone itself, built on the app's existing services: how hot and how full it is, the flashlight, and sharing a
 * workspace file. They appear only where the native device module has the method. Files, calendar, reminders, message drafts and
 * location already have their own chat tools and are not repeated here.
 */
import { NativeModules } from 'react-native';
import type { ToolSpec } from '../aitools/types';
import { workspaceDir } from '../atlasTools/deviceTools';
import { listVolumes } from '../atlasTools/storage';
import { shareItem } from '../utils/shareItem';

type Native = Record<string, (...a: unknown[]) => Promise<unknown>>;
const device = (): Native | undefined => NativeModules.AtlasDevice as Native | undefined;
const has = (method: string): boolean => typeof device()?.[method] === 'function';
const need = (method: string): (() => string | null) => () => (has(method) ? null : 'This device does not have that.');
const gb = (n: number): number => Math.round((n / 1e9) * 10) / 10;
/** Android's thermal status numbers. The device module answers -1 when it cannot tell. */
const THERMAL = ['none', 'light', 'moderate', 'severe', 'critical', 'emergency', 'shutdown'];

/** A reading from the device module, or null when it answered with its "cannot read it" value. */
async function reading(method: string, unreadable: number): Promise<number | null> {
  try { const v = await device()?.[method]?.(); return typeof v === 'number' && v !== unreadable && v > -100 ? v : null; } catch { return null; }
}

export const PHONE_TOOLS: ToolSpec[] = [
  { name: 'device_status', description: 'How the phone is doing: battery temperature in degrees C (when it can be read), how hot the processor is running (thermal status) and the storage volumes with free space. Use it before a long job, or when the phone feels hot or slow.', tags: ['battery', 'temperature', 'hot', 'thermal', 'storage', 'free space', 'phone status', 'device health', 'overheating', 'disk space'],
    input: {}, output: 'Battery temperature, thermal status and storage volumes (each can be null when this device cannot tell).', permissions: ['compute'], available: need('getThermalStatus'),
    run: async () => {
      const [temp, thermal, volumes] = await Promise.all([reading('getBatteryTemperature', -999), reading('getThermalStatus', -1), listVolumes()]);
      return {
        batteryTemperatureC: temp,
        thermalStatus: thermal === null ? null : THERMAL[thermal] ?? `level ${thermal}`,
        storage: volumes.map((v) => ({ where: v.path, removable: v.removable, totalGB: gb(v.total), freeGB: gb(v.free) })),
      };
    } },
  { name: 'device_torch', description: 'Turn the phone flashlight (torch) on or off. The person is asked first.', tags: ['flashlight', 'torch', 'light', 'turn on light'],
    input: { on: { type: 'boolean', description: 'true for on, false for off', required: true } }, output: 'Whether the torch is now on.', permissions: ['device'], ownConfirm: true, available: need('setTorch'),
    run: async (a, ctx) => {
      const on = !!a.on;
      if (!ctx.confirm) throw new Error('The flashlight needs the person\'s permission, and there is no way to ask here.');
      if (!(await ctx.confirm('Allow the AI to use the flashlight?', `Turn the flashlight ${on ? 'on' : 'off'}.`))) throw new Error('The person said no.');
      const worked = await device()!.setTorch!(on);
      if (worked === false) throw new Error('This device has no flashlight, or it could not be switched.');
      return { torch: on };
    } },
  { name: 'device_share', description: 'Share a file from the Atlas workspace with another app (messages, mail, cloud). The person picks where it goes, and is asked first.', tags: ['share', 'send file', 'attach', 'export to app', 'share file'],
    input: { name: { type: 'string', description: 'File name in the workspace', required: true, maxLength: 200 }, title: { type: 'string', description: 'Title shown in the share sheet', maxLength: 80 } }, output: 'Whether the share sheet was opened.', permissions: ['files.read'], ownConfirm: true, available: need('shareFile'),
    run: async (a, ctx) => {
      const file = String(a.name);
      if (/[\\/]|\.\./.test(file)) throw new Error('Give just the file name, as it appears in the workspace.');
      if (!ctx.confirm) throw new Error('Sharing needs the person\'s permission, and there is no way to ask here.');
      if (!(await ctx.confirm('Share this file?', `The file "${file}" from your Atlas workspace will be offered to the app you pick.`))) throw new Error('The person said no.');
      const opened = await shareItem({ file: `${(await workspaceDir()).replace(/\/+$/, '')}/${file}`, title: String(a.title ?? file) });
      if (!opened) throw new Error('The share sheet could not be opened.');
      return { opened: true };
    } },
];
